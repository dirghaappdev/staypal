-- Upgrade default cryptic bed category codes (A1, B1, C1, D1, E1) to catchy, self-descriptive tier codes
-- Only updates rows that still match the starter codes and don't collide with user-created codes.

do $$
declare
  rec record;
  mapping text[][] := array[
    array['A1', 'BREEZE'],
    array['B1', 'HAVEN'],
    array['C1', 'SKYLINE'],
    array['D1', 'LOUNGE'],
    array['E1', 'COSY']
  ];
  m text[];
begin
  foreach m slice 1 in array mapping loop
    for rec in
      select id, owner_id
      from public.bed_categories
      where code = m[1]
        and not exists (
          select 1 from public.bed_categories bc2
          where bc2.owner_id = bed_categories.owner_id
            and bc2.code = m[2]
        )
    loop
      update public.bed_categories
      set code = m[2]
      where id = rec.id;

      update public.beds
      set bed_code = replace(bed_code, '-' || m[1] || '-', '-' || m[2] || '-')
      where category_id = rec.id
        and bed_code like '%-' || m[1] || '-%'
        and not exists (
          select 1 from public.beds b2
          where b2.owner_id = beds.owner_id
            and b2.bed_code = replace(beds.bed_code, '-' || m[1] || '-', '-' || m[2] || '-')
        );
    end loop;
  end loop;
end $$;
