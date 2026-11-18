// fix_text_key_spaces.sql: names typed with a no-break (or other Unicode) space match
// names typed with a normal space, including data saved before the fix.
export const title = "Every kind of space counts as a space (fix_text_key_spaces.sql)";

const NBSP = " ";

export async function run({ db, as, q, migrate, apply, check }) {
  await migrate({ through: "migrations/harden_mind_maps.sql" });
  const uploader = "11111111-1111-4111-8111-111111111111";
  await db.query("insert into auth.users (id, email, raw_user_meta_data) values ($1, 'x@example.com', '{}')", [uploader]);
  const uni = (await db.query("select id from public.universities where name_ko = '경성대학교'")).rows[0].id;

  // Saved before the fix.
  const course = (await db.query("insert into public.courses (university_id, name) values ($1, $2) returning id", [uni, `Data${NBSP}Structures`])).rows[0].id;
  await db.query(
    `insert into public.materials (title, sector, material_type, description, visibility, extracted_text, file_path, file_name, file_size, uploader_id, consent_at, course_id, professor_name)
     values ('Notes', 'Law', 'Lecture', 'x', 'public', '', $1, 'f.pdf', 1, $2, now(), $3, $4)`,
    [`${uploader}/a/1.pdf`, uploader, course, `Kim${NBSP}Minsu`],
  );
  const before = (await db.query("select professor_key from public.materials")).rows[0].professor_key;
  check("before the fix, the no-break space stayed in the key", before === `kim${NBSP}minsu`, JSON.stringify(before));

  await apply("migrations/fix_text_key_spaces.sql");
  await apply("migrations/fix_text_key_spaces.sql");

  const m = (await db.query("select professor_key, search_key from public.materials")).rows[0];
  check("professor key recomputed: matches the app's key", m.professor_key === "kimminsu", m.professor_key);
  check("search key recomputed", m.search_key.includes("|kimminsu|"), m.search_key);
  const c = (await db.query("select name, name_key from public.courses where id = $1", [course])).rows[0];
  check("course name tidied to a normal space, key recomputed", c.name === "Data Structures" && c.name_key === "datastructures", JSON.stringify(c));
  const dup = await as(uploader, () => q("insert into public.courses (university_id, name) values ($1, 'data structures')", [uni]));
  check("the same name typed with normal spaces is refused as a duplicate", dup.error?.code === "23505", dup.error?.code);
  const ideographic = (await db.query("select public.text_key($1) as k", [`Kim　Minsu`])).rows[0].k;
  check("an ideographic space (U+3000) also counts as a space", ideographic === "kimminsu", ideographic);
}
