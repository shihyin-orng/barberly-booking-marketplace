-- M4: hairstyle knowledge base (RAG) + similarity search + a spending limit for /api/ai/autofill.
-- Hardened vs. the course template:
--   * clients have no write grant on style_refs (not only no policy)
--   * ai_runs + claim_ai_run: anyone can sign up as a shop, so every run is counted before OpenAI is
--     called and refused past the per-shop or platform-wide daily limit

-- ── the knowledge base ──
create extension if not exists vector with schema extensions;

create table public.style_refs (
  id          uuid primary key default gen_random_uuid(),
  name        text not null unique,
  category    text not null check (category in ('cut','color','perm','beard')),
  description text not null,             -- name + description is the text that gets embedded
  embedding   extensions.vector(1536),   -- filled by /api/ai/autofill (text-embedding-3-small); null = to do
  created_at  timestamptz not null default now()
);
create index idx_style_refs_embedding on public.style_refs using hnsw (embedding extensions.vector_cosine_ops);

alter table public.style_refs enable row level security;
create policy "style_refs_select_all" on public.style_refs for select using (true);
revoke all on public.style_refs from anon, authenticated;
grant select on public.style_refs to anon, authenticated;
grant select, insert, update, delete on public.style_refs to service_role;

-- Closest references by cosine similarity: the "retrieval" step. Server only.
create function public.match_style_refs(query_embedding extensions.vector(1536), match_count int default 3)
returns table (id uuid, name text, category text, description text, similarity float)
language sql stable set search_path = '' as $$
  select r.id, r.name, r.category, r.description,
         1 - (r.embedding operator(extensions.<=>) query_embedding)
  from public.style_refs r
  where r.embedding is not null
  order by r.embedding operator(extensions.<=>) query_embedding
  limit least(greatest(match_count, 1), 10);
$$;
revoke all on function public.match_style_refs(extensions.vector, int) from public, anon, authenticated;
grant execute on function public.match_style_refs(extensions.vector, int) to service_role;

-- ── the spending limit ──
create table public.ai_runs (
  id         bigint generated always as identity primary key,
  shop_id    uuid references public.profiles(id) on delete set null,  -- a deleted shop's runs still count for the platform
  created_at timestamptz not null default now()
);
create index idx_ai_runs_created on public.ai_runs(created_at);
alter table public.ai_runs enable row level security;  -- no policy and no grant: server only
revoke all on public.ai_runs from anon, authenticated;

-- Counts one run and returns 'ok', or returns which limit is used up ('shop' / 'platform') and counts nothing.
create function public.claim_ai_run(p_shop_id uuid, p_shop_limit int, p_platform_limit int)
returns text language plpgsql security definer set search_path = '' as $$
begin
  -- One at a time, so parallel requests can't all slip under the limit.
  perform pg_advisory_xact_lock(hashtext('claim_ai_run'));
  if (select count(*) from public.ai_runs where shop_id = p_shop_id and created_at > now() - interval '24 hours') >= p_shop_limit then
    return 'shop';
  end if;
  if (select count(*) from public.ai_runs where created_at > now() - interval '24 hours') >= p_platform_limit then
    return 'platform';
  end if;
  insert into public.ai_runs (shop_id) values (p_shop_id);
  return 'ok';
end; $$;
revoke all on function public.claim_ai_run(uuid, int, int) from public, anon, authenticated;
grant execute on function public.claim_ai_run(uuid, int, int) to service_role;

-- ── 24 starter references (embedding stays null until the first run) ──
insert into public.style_refs (name, category, description) values
-- 剪 cut
('漸層推剪 Fade', 'cut', '兩側與後頸用電剪由短到長做出明顯漸層，頂部保留 3–6 公分，可抓出紋理或往後梳。輪廓乾淨俐落，常見於上班族與學生。'),
('兩側推高 Undercut', 'cut', '兩側與後方剃短甚至貼頭皮，與頂部長髮之間有明顯斷層、不做漸層，頂部長度較長可往後梳或往側邊放。'),
('油頭 Slick Back', 'cut', '頂部留 6–10 公分，用髮油或髮蠟整齊往後梳，表面有光澤，兩側修短或推漸層。紳士、復古感。'),
('側分油頭 Side Part', 'cut', '明確的側分線，一側往後往旁梳順，另一側短，表面有光澤。正式場合常見。'),
('飛機頭 Pompadour', 'cut', '前額頭髮高高往上往後吹出蓬度與弧度，兩側短，造型量感集中在前方。'),
('寸頭 Crew Cut', 'cut', '整頭短髮，頂部略長於兩側，約 1–3 公分，好整理、不需造型品。'),
('平頭 Buzz Cut', 'cut', '整頭用電剪剃成同一長度，通常 0.3–1.2 公分，輪廓圓順。'),
('韓系逗號瀏海 Comma Hair', 'cut', '瀏海往內彎成逗號形狀，蓋住部分額頭，兩側較服貼，整體柔和，常搭配吹整或微燙。'),
('韓系中分 Center Part', 'cut', '頭髮中間分線，兩側瀏海自然垂落成弧形窗簾感，長度約到眉毛或顴骨。'),
('紋理短碎 Textured Crop', 'cut', '頂部剪出參差碎髮與紋理，瀏海短而平、略往前，兩側漸層，蓬鬆有空氣感。'),
('狼尾 Mullet', 'cut', '前方與兩側較短，後頸頭髮留長，層次明顯，帶街頭或復古風格。'),
('男士長髮修剪 Long Hair Trim', 'cut', '及耳或及肩的長髮，修剪髮尾與打薄層次，保持長度與自然垂墜。'),
-- 染 color
('全頭染黑或染棕 Single Color', 'color', '整頭染成單一顏色，多為自然黑、深棕或亞麻棕，遮白髮或改變髮色調性。'),
('霧灰色 Ash Gray', 'color', '先漂淺再上灰色調，髮色帶霧面感、偏冷色，常需漂髮一至兩次。'),
('挑染 Highlights', 'color', '只挑部分髮束漂淺或染亮色，形成條狀或細絲狀的明暗對比。'),
('漂髮 Bleach', 'color', '用漂粉把髮色退淺到金黃或更淺，作為後續染淺色或特殊色的底。'),
('特殊色 Fashion Color', 'color', '紫、藍、粉、紅等高彩度顏色，通常需先漂髮，顏色鮮明。'),
-- 燙 perm
('韓系紋理燙 Texture Perm', 'perm', '頂部燙出自然蓬鬆的捲度與紋理，捲度鬆散不明顯，吹乾就有造型感。'),
('羊毛捲 Afro Perm', 'perm', '整頭燙出細小緊密的捲度，蓬鬆有份量，視覺上像羊毛。'),
('鋼夾燙 Twist Perm', 'perm', '用鋼夾或細棒捲出明顯的條狀或螺旋捲度，捲度立體、街頭感強。'),
('男士離子燙 Straightening', 'perm', '把自然捲或毛躁的頭髮燙直，表面平順服貼。'),
-- 鬍 beard
('鬍子修整 Beard Trim', 'beard', '修短並修齊鬍子長度與邊線，保持整體形狀乾淨。'),
('鬍型雕刻 Beard Shaping', 'beard', '用剃刀與電剪雕出鬍子輪廓，臉頰與下巴線條銳利，可搭配漸層與髮型銜接。'),
('熱毛巾刮鬍 Hot Towel Shave', 'beard', '熱毛巾敷臉後用直刀把鬍子刮乾淨，含修容與保養。');
