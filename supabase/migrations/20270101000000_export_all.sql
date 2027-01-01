-- 전체 내보내기가 API의 행 상한(max_rows 1,000)에서 잘리지 않게, 종류별 결과를 값 하나로 돌려준다.
-- 권한 확인(서점의 활성 대표만)은 안에서 부르는 export_store_dataset이 한다.
create function export_store_dataset_all(p_store uuid, p_kind text)
returns jsonb
language sql stable set search_path = public as $$
  select coalesce(jsonb_agg(j), '[]'::jsonb) from export_store_dataset(p_store, p_kind) j
$$;

revoke execute on function export_store_dataset_all(uuid, text) from public, anon;
grant execute on function export_store_dataset_all(uuid, text) to authenticated;
