// Verificación PostgreSQL en memoria. No lee .env.local ni conecta a Supabase.
import { readFileSync } from "node:fs";
import { PGlite } from "../.tools/field-qa/node_modules/@electric-sql/pglite/dist/index.js";
import assert from "node:assert/strict";
const db = new PGlite();
await db.exec(`create role authenticated; create role service_role; create schema auth; create table auth.users(id uuid primary key,email text,email_confirmed_at timestamptz,raw_user_meta_data jsonb default '{}');
create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
create schema storage; create table storage.buckets(id text primary key,name text,public boolean,file_size_limit bigint);create table storage.objects(id uuid,bucket_id text,name text);
create function storage.foldername(text) returns text[] language sql as $$select string_to_array($1,'/')$$;`);
await db.exec(
  readFileSync("supabase/migrations/0001_pilot.sql", "utf8").replace(
    "create extension if not exists pgcrypto;",
    "",
  ),
);
await db.exec(
  readFileSync("supabase/migrations/0002_simple_field_capture.sql", "utf8"),
);
await db.exec(
  readFileSync("supabase/migrations/0003_field_redesign.sql", "utf8"),
);
await db.exec(
  readFileSync("supabase/migrations/0003_field_redesign.sql", "utf8"),
);
const owner = crypto.randomUUID(),
  operator = crypto.randomUUID(),
  org = crypto.randomUUID(),
  foreign = crypto.randomUUID();
await db.query("insert into auth.users(id) values($1),($2)", [owner, operator]);
await db.query(
  "insert into organizaciones(id,nombre) values($1,'Prueba'),($2,'Ajena')",
  [org, foreign],
);
await db.query(
  "insert into miembros_organizacion(organizacion_id,usuario_id,rol) values($1,$2,'propietario'),($1,$3,'operador')",
  [org, owner, operator],
);
await db.query("select set_config('request.jwt.claim.sub',$1,false)", [owner]);
const call = async (command) =>
  (
    await db.query("select operar_campo($1,$2::jsonb) as result", [
      org,
      JSON.stringify(command),
    ])
  ).rows[0].result;
const productId = crypto.randomUUID();
await call({
  type: "product",
  clientId: crypto.randomUUID(),
  product: {
    id: productId,
    name: "Mirador 25 SC",
    ingredient: "Azoxystrobin",
    category: "Fungicida",
    unit: "cc",
    dose: 200,
    doseUnit: "cc/ha",
    active: true,
  },
});
const planId = crypto.randomUUID();
const activities = [
  [-30, "Rastra"],
  [0, "Siembra"],
  [20, "Atomizo 1"],
].map(([day, name], i) => ({
  id: crypto.randomUUID(),
  name,
  day,
  phase: day <= 0 ? "preparacion" : "vegetativo",
  description: "",
  kind: "dias_siembra",
  before: 0,
  after: 0,
  inputs:
    i === 2
      ? [{ productId, dose: 200, unit: "cc/ha", basis: "superficie" }]
      : [],
}));
const save = {
  type: "savePlan",
  clientId: planId,
  sourceId: null,
  familyId: planId,
  name: "Plan Pablo Test",
  activities,
};
assert.equal((await call(save)).version, 1);
assert.equal((await call(save)).version, 1);
const lotId = crypto.randomUUID();
const dates = ["2026-04-24", "2026-05-24", "2026-06-13"];
const snapshot = activities.map((a, i) => ({
  ...a,
  id: crypto.randomUUID(),
  date: dates[i],
  originalDate: dates[i],
  quantities:
    i === 2 ? [{ productId, value: 60, unit: "cc", basis: "superficie" }] : [],
}));
await call({
  type: "createLot",
  clientId: lotId,
  name: "Lote Test",
  areaHa: 0.3,
  plantingDate: "2026-05-24",
  variety: "Valencia",
  planId,
  lotSnapshot: { activities: snapshot },
});
const executionId = crypto.randomUUID();
const execute = {
  type: "execute",
  clientId: crypto.randomUUID(),
  lotId,
  activityId: snapshot[2].id,
  execution: {
    id: executionId,
    date: "2026-06-15",
    outcome: "completa",
    note: "",
    inputs: [],
  },
};
await call(execute);
await call(execute);
assert.equal(
  (await db.query("select count(*)::int n from actividades_ejecutadas")).rows[0]
    .n,
  1,
);
await call({
  type: "details",
  clientId: crypto.randomUUID(),
  lotId,
  activityId: snapshot[2].id,
  execution: {
    ...execute.execution,
    note: "Real",
    inputs: [{ productId, amount: 60, unit: "cc", applied: true }],
  },
});
assert.equal(
  (
    await db.query(
      "select fecha_programada::text d from actividades_planificadas where id=$1",
      [snapshot[2].id],
    )
  ).rows[0].d,
  "2026-06-13",
);
await call({
  type: "extra",
  clientId: crypto.randomUUID(),
  lotId,
  activity: { ...activities[2], name: "Aplicación correctiva" },
  execution: {
    id: crypto.randomUUID(),
    date: "2026-06-16",
    outcome: "completa",
    note: "",
    inputs: [],
  },
});
assert.equal(
  (
    await db.query(
      "select count(*)::int n from actividades_base where programa_id=$1",
      [planId],
    )
  ).rows[0].n,
  3,
);
await call({
  ...save,
  clientId: crypto.randomUUID(),
  sourceId: planId,
  activities: activities.map((a) => ({ ...a, day: a.day + 2 })),
});
assert.equal(
  (await db.query("select programa_id from lotes where id=$1", [lotId])).rows[0]
    .programa_id,
  planId,
);
assert.equal(
  (await db.query("select count(*)::int n from costos")).rows[0].n,
  0,
);
// Cambio de D0 futuro: mueve solo lo no ejecutado y conserva el origen.
const shift = (date, days) => {
  const d = new Date(`${date}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
};
const future = shift(new Date().toISOString().slice(0, 10), 90),
  futureLot = crypto.randomUUID();
const futureSnapshot = activities.map((a) => ({
  ...a,
  id: crypto.randomUUID(),
  date: shift(future, a.day),
  originalDate: shift(future, a.day),
  quantities: [],
}));
await call({
  type: "createLot",
  clientId: futureLot,
  name: "Futuro",
  areaHa: 0.3,
  plantingDate: future,
  variety: "Valencia",
  planId,
  lotSnapshot: { activities: futureSnapshot },
});
await call({
  type: "execute",
  clientId: crypto.randomUUID(),
  lotId: futureLot,
  activityId: futureSnapshot[0].id,
  execution: {
    id: crypto.randomUUID(),
    date: shift(future, -30),
    outcome: "completa",
    note: "",
    inputs: [],
  },
});
await call({
  type: "plantingDate",
  clientId: crypto.randomUUID(),
  lotId: futureLot,
  expectedDate: future,
  date: shift(future, 3),
});
const futureRows = (
  await db.query(
    "select id,fecha_programada::text date,fecha_objetivo_original::text original from actividades_planificadas where lote_id=$1",
    [futureLot],
  )
).rows;
assert.equal(
  futureRows.find((a) => a.id === futureSnapshot[0].id).date,
  shift(future, -30),
);
assert.equal(
  futureRows.find((a) => a.id === futureSnapshot[2].id).date,
  shift(future, 23),
);
assert.equal(
  futureRows.find((a) => a.id === futureSnapshot[2].id).original,
  shift(future, 20),
);
assert.equal(
  (await db.query("select count(*)::int n from reprogramaciones")).rows[0].n,
  2,
);
// El dinero histórico persiste, pero no se genera dinero en el flujo nuevo.
await db.query(
  "insert into costos(organizacion_id,lote_id,descripcion,categoria,monto,fecha_gasto,estado) values($1,$2,'Histórico','otro',100,current_date,'real')",
  [org, lotId],
);
await db.query("select set_config('request.jwt.claim.sub',$1,false)", [
  operator,
]);
await assert.rejects(
  call({ ...save, clientId: crypto.randomUUID() }),
  /propietario/,
);
await assert.rejects(
  db.query("select operar_campo($1,$2)", [foreign, JSON.stringify(execute)]),
  /Acceso/,
);
await db.exec("set role authenticated");
assert.equal(
  (await db.query("select count(*)::int n from costos")).rows[0].n,
  0,
);
assert.equal(
  (await db.query("select count(*)::int n from lotes")).rows[0].n,
  2,
);
await db.exec("reset role");
await db.query(
  "update miembros_organizacion set activo=false where usuario_id=$1",
  [operator],
);
await assert.rejects(
  call({ ...execute, clientId: crypto.randomUUID() }),
  /Acceso/,
);
// Migración multiusuario sobre historia realista ya creada. No se reconstruye nada.
// Fotografías completas, no sólo conteos: incluye historial, costos y relaciones.
async function agriculturalSnapshot() {
  const tables = (
    await db.query(`select tablename from pg_tables where schemaname='public'
    and tablename not in ('organizaciones','miembros_organizacion','perfiles','invitaciones_finca') order by tablename`)
  ).rows;
  const result = {};
  for (const { tablename } of tables) {
    const quoted = '"' + tablename.replaceAll('"', '""') + '"';
    result[tablename] = (
      await db.query(
        `select coalesce(jsonb_agg(to_jsonb(t) order by t.id),'[]'::jsonb) data from public.${quoted} t`,
      )
    ).rows[0].data;
  }
  return result;
}
const historicalRows = await agriculturalSnapshot();
const before = (
  await db.query(
    "select (select count(*) from lotes)::int lots,(select count(*) from programas_base)::int plans,(select count(*) from productos)::int products,(select count(*) from actividades_ejecutadas)::int executions,(select count(*) from actividades_planificadas where origen<>'programa_base')::int extras",
  )
).rows[0];
await db.query(
  "update auth.users set email=case when id=$1 then 'a@example.test' else 'b@example.test' end,email_confirmed_at=now()",
  [owner],
);
await db.query(
  "update miembros_organizacion set activo=true where usuario_id=$1",
  [operator],
);
const migration = readFileSync(
  "supabase/migrations/0004_multi_tenant_auth.sql",
  "utf8",
);
assert.doesNotMatch(migration, /pg_get_functiondef\s*\(/i);
assert.match(
  migration,
  /create or replace function public\.operar_campo\(org uuid, command jsonb\)/i,
);
// Simula una definición remota con formato distinto al literal de 0003.
const originalDefinition = (
  await db.query(
    "select pg_get_functiondef('public.operar_campo(uuid,jsonb)'::regprocedure) definition",
  )
).rows[0].definition;
const differentlyFormatted = originalDefinition.replace(
  "if action in (",
  "if action   in (",
);
assert.notEqual(differentlyFormatted, originalDefinition);
await db.exec(differentlyFormatted);
const permissionBefore = (
  await db.query(
    "select has_table_privilege('authenticated','public.lotes','INSERT') allowed",
  )
).rows[0].allowed;
// Error deliberado AL FINAL: BEGIN/COMMIT debe deshacer incluso los cambios de funciones y permisos.
await assert.rejects(
  db.exec(migration.replace("notify pgrst,'reload schema';", "select 1/0;")),
  /division by zero/,
);
await db.exec("rollback");
assert.equal(
  (await db.query("select to_regclass('public.perfiles') name")).rows[0].name,
  null,
);
assert.equal(
  (
    await db.query(
      "select has_table_privilege('authenticated','public.lotes','INSERT') allowed",
    )
  ).rows[0].allowed,
  permissionBefore,
);
assert.equal(
  (
    await db.query(
      "select pg_get_functiondef('public.operar_campo(uuid,jsonb)'::regprocedure) definition",
    )
  ).rows[0].definition,
  differentlyFormatted,
);
assert.deepEqual(await agriculturalSnapshot(), historicalRows);
console.log(
  "SQL SAFETY OK: estado posterior a 0003; fallo deliberado produce rollback íntegro de DDL, permisos, función y datos.",
);
// Restaurar la definición ORIGINAL: la primera aplicación exitosa parte exactamente de 0003 + historia de prueba.
await db.exec(originalDefinition);
await db.exec(migration);
assert.deepEqual(await agriculturalSnapshot(), historicalRows);
const installedDefinition = (
  await db.query(
    "select pg_get_functiondef('public.operar_campo(uuid,jsonb)'::regprocedure) definition",
  )
).rows[0].definition;
assert.doesNotMatch(installedDefinition, /public\.es_propietario\(org\)/);
// Garantiza que copiar la definición no cambió el motor fuera de los dos permisos solicitados.
let expectedDefinition = originalDefinition;
for (const guard of [
  "if action in ('savePlan','createLot','plantingDate') and not public.es_propietario(org) then raise exception 'Acción del propietario'; end if;",
  "if exists(select 1 from productos where id=product_id) and not public.es_propietario(org) then raise exception 'Acción del propietario'; end if;",
]) {
  assert.equal(expectedDefinition.split(guard).length, 2);
  expectedDefinition = expectedDefinition.replace(guard, "");
}
const normalizeSQL = (value) =>
  value
    .replace(/--[^\r\n]*/g, "")
    .replace(/\s+/g, " ")
    .trim();
assert.equal(
  normalizeSQL(installedDefinition),
  normalizeSQL(expectedDefinition),
);
console.log(
  "SQL BASELINE OK: aplicación completa desde la definición exacta de 0003; filas históricas sin cambios.",
);
// También cubrir una función remota de formato distinto, sin confiar en coincidencias literales.
await db.exec(differentlyFormatted);
await db.exec(migration);
assert.doesNotMatch(
  (
    await db.query(
      "select pg_get_functiondef('public.operar_campo(uuid,jsonb)'::regprocedure) definition",
    )
  ).rows[0].definition,
  /public\.es_propietario\(org\)/,
);
await db.exec(migration);
assert.deepEqual(await agriculturalSnapshot(), historicalRows);
console.log(
  "SQL MIGRATION OK: definición explícita reemplaza incluso un formato remoto diferente; reaplicación segura; todas las filas agrícolas idénticas.",
);
assert.deepEqual(
  (
    await db.query(
      "select (select count(*) from lotes)::int lots,(select count(*) from programas_base)::int plans,(select count(*) from productos)::int products,(select count(*) from actividades_ejecutadas)::int executions,(select count(*) from actividades_planificadas where origen<>'programa_base')::int extras",
    )
  ).rows[0],
  before,
);
assert.equal(
  (await db.query("select creada_por from organizaciones where id=$1", [org]))
    .rows[0].creada_por,
  owner,
);
const outsider = crypto.randomUUID(),
  farmC = crypto.randomUUID(),
  newUser = crypto.randomUUID();
await db.query(
  "insert into auth.users(id,email,email_confirmed_at) values($1,'c@example.test',now()),($2,'new@example.test',now())",
  [outsider, newUser],
);
await db.query("select set_config('request.jwt.claim.sub',$1,false)", [
  outsider,
]);
await db.exec("set role authenticated");
assert.equal(
  (await db.query("select crear_finca($1,'Otra Finca') id", [farmC])).rows[0]
    .id,
  farmC,
);
assert.equal(
  (await db.query("select crear_finca($1,'Otra Finca') id", [farmC])).rows[0]
    .id,
  farmC,
);
assert.equal(
  (
    await db.query(
      "select count(*)::int n from miembros_organizacion where organizacion_id=$1",
      [farmC],
    )
  ).rows[0].n,
  1,
);
assert.equal(
  (
    await db.query(
      "select count(*)::int n from lotes where organizacion_id=$1",
      [org],
    )
  ).rows[0].n,
  0,
);
await assert.rejects(
  db.query("select operar_campo($1,$2)", [
    org,
    JSON.stringify({ ...save, clientId: crypto.randomUUID() }),
  ]),
  /Acceso/,
);
await assert.rejects(
  db.query("select operar_campo($1,$2)", [
    org,
    JSON.stringify({ ...execute, clientId: crypto.randomUUID() }),
  ]),
  /Acceso/,
);
await assert.rejects(
  db.query(
    "insert into lotes(organizacion_id,codigo,nombre,area_m2,fecha_siembra) values($1,'x','x',100,current_date)",
    [org],
  ),
  /permission denied/,
);
await assert.rejects(
  db.query(
    "update programas_base set nombre='Ataque' where organizacion_id=$1",
    [org],
  ),
  /permission denied/,
);
await assert.rejects(db.query("select lista_miembros($1)", [org]), /Acceso/);
await db.query("select set_config('request.jwt.claim.sub',$1,false)", [
  operator,
]);
assert.equal(
  (
    await db.query(
      "select count(*)::int n from lotes where organizacion_id=$1",
      [org],
    )
  ).rows[0].n,
  2,
);
assert.equal(
  (
    await db.query("select count(*)::int n from organizaciones where id=$1", [
      farmC,
    ])
  ).rows[0].n,
  0,
);
await call({ ...save, clientId: crypto.randomUUID(), name: "Plan de miembro" });
await call({
  type: "product",
  clientId: crypto.randomUUID(),
  product: {
    id: productId,
    name: "Mirador 25 SC",
    category: "Fungicida",
    unit: "cc",
    ingredient: "Azoxystrobin",
    active: true,
  },
});
await assert.rejects(
  db.query("select administrar_finca($1,'remove',$2)", [org, owner]),
  /Acceso/,
);
await db.query("select set_config('request.jwt.claim.sub',$1,false)", [owner]);
await assert.rejects(
  db.query("select administrar_finca($1,'remove',$2)", [org, owner]),
  /Último/,
);
const invite = (
  await db.query("select preparar_invitacion($1,'NEW@EXAMPLE.TEST') result", [
    org,
  ])
).rows[0].result;
const duplicate = (
  await db.query("select preparar_invitacion($1,'new@example.test') result", [
    org,
  ])
).rows[0].result;
assert.equal(invite.id, duplicate.id);
await db.query("select set_config('request.jwt.claim.sub',$1,false)", [
  outsider,
]);
await assert.rejects(
  db.query("select aceptar_invitacion($1)", [invite.id]),
  /Invitación/,
);
await db.query("select set_config('request.jwt.claim.sub',$1,false)", [
  newUser,
]);
assert.equal(
  (await db.query("select count(*)::int n from mis_invitaciones()")).rows[0].n,
  1,
);
assert.equal(
  (await db.query("select aceptar_invitacion($1) org", [invite.id])).rows[0]
    .org,
  org,
);
assert.equal(
  (await db.query("select aceptar_invitacion($1) org", [invite.id])).rows[0]
    .org,
  org,
);
assert.equal(
  (
    await db.query(
      "select count(*)::int n from miembros_organizacion where organizacion_id=$1 and usuario_id=$2",
      [org, newUser],
    )
  ).rows[0].n,
  1,
);
await db.query("select set_config('request.jwt.claim.sub',$1,false)", [owner]);
await db.query("select administrar_finca($1,'remove',$2)", [org, newUser]);
await db.query("select set_config('request.jwt.claim.sub',$1,false)", [
  newUser,
]);
await assert.rejects(
  db.query("select aceptar_invitacion($1)", [invite.id]),
  /Acceso retirado/,
);
await assert.rejects(
  call({ ...execute, clientId: crypto.randomUUID() }),
  /Acceso/,
);
await db.exec("reset role");
await db.query("select set_config('request.jwt.claim.sub',$1,false)", [owner]);
await db.exec("set role authenticated");
const waiting = (
  await db.query(
    "select preparar_invitacion($1,'waiting@example.test') result",
    [org],
  )
).rows[0].result;
assert.equal(waiting.existing, false);
const waitingUser = crypto.randomUUID();
await db.exec("reset role");
await db.query(
  "insert into auth.users(id,email,email_confirmed_at) values($1,'waiting@example.test',now())",
  [waitingUser],
);
await db.query("select set_config('request.jwt.claim.sub',$1,false)", [
  waitingUser,
]);
await db.exec("set role authenticated");
assert.equal(
  (await db.query("select aceptar_invitacion($1) org", [waiting.id])).rows[0]
    .org,
  org,
);
await db.query("select set_config('request.jwt.claim.sub',$1,false)", [owner]);
const cancelled = (
  await db.query("select preparar_invitacion($1,'new@example.test') result", [
    org,
  ])
).rows[0].result;
await db.query("select administrar_finca($1,'cancel',$2)", [org, cancelled.id]);
await db.query("select set_config('request.jwt.claim.sub',$1,false)", [
  newUser,
]);
await assert.rejects(
  db.query("select aceptar_invitacion($1)", [cancelled.id]),
  /Invitación/,
);
await db.exec("reset role");
await db.query("select set_config('request.jwt.claim.sub',$1,false)", [owner]);
const expired = (
  await db.query("select preparar_invitacion($1,'new@example.test') result", [
    org,
  ])
).rows[0].result;
await db.query(
  "update invitaciones_finca set expira_en=now()-interval '1 minute' where id=$1",
  [expired.id],
);
await db.query("select set_config('request.jwt.claim.sub',$1,false)", [
  newUser,
]);
await db.exec("set role authenticated");
await assert.rejects(
  db.query("select aceptar_invitacion($1)", [expired.id]),
  /vencida/,
);
await db.exec("reset role");
// Regresión: propietario retirado + reinvitación normal NO recupera privilegios administrativos.
const formerOwner = crypto.randomUUID();
await db.query(
  "insert into auth.users(id,email,email_confirmed_at) values($1,'former-owner@example.test',now())",
  [formerOwner],
);
await db.query(
  `insert into miembros_organizacion(organizacion_id,usuario_id,rol,invitado_por,aceptado_en,actualizado_en)
 values($1,$2,'propietario',$3,'2000-01-01','2000-01-01')`,
  [org, formerOwner, outsider],
);
await db.query("select set_config('request.jwt.claim.sub',$1,false)", [owner]);
await db.exec("set role authenticated");
assert.equal(
  (
    await db.query(
      "select count(*)::int n from miembros_organizacion where organizacion_id=$1 and activo and rol='propietario'",
      [org],
    )
  ).rows[0].n,
  2,
);
await db.query("select administrar_finca($1,'remove',$2)", [org, formerOwner]);
await db.exec("reset role");
await db.query(
  "update miembros_organizacion set eliminado_en=now() where organizacion_id=$1 and usuario_id=$2",
  [org, formerOwner],
);
const retired = (
  await db.query(
    "select * from miembros_organizacion where organizacion_id=$1 and usuario_id=$2",
    [org, formerOwner],
  )
).rows[0];
assert.equal(retired.rol, "propietario");
assert.equal(retired.activo, false);
await db.exec("set role authenticated");
const reinvite = (
  await db.query(
    "select preparar_invitacion($1,'former-owner@example.test') result",
    [org],
  )
).rows[0].result;
await db.query("select set_config('request.jwt.claim.sub',$1,false)", [
  formerOwner,
]);
await db.query("select aceptar_invitacion($1)", [reinvite.id]);
const reactivated = (
  await db.query(
    "select * from miembros_organizacion where organizacion_id=$1 and usuario_id=$2",
    [org, formerOwner],
  )
).rows[0];
assert.equal(reactivated.rol, "operador");
assert.equal(reactivated.activo, true);
assert.equal(reactivated.eliminado_en, null);
assert.equal(reactivated.id, retired.id);
assert.deepEqual(reactivated.creado_en, retired.creado_en);
assert.equal(reactivated.invitado_por, owner);
assert.notDeepEqual(reactivated.aceptado_en, retired.aceptado_en);
assert.notDeepEqual(reactivated.actualizado_en, retired.actualizado_en);
await db.query("select aceptar_invitacion($1)", [reinvite.id]);
assert.deepEqual(
  (
    await db.query(
      "select * from miembros_organizacion where organizacion_id=$1 and usuario_id=$2",
      [org, formerOwner],
    )
  ).rows[0],
  reactivated,
);
await assert.rejects(
  db.query("select administrar_finca($1,'rename','No autorizado')", [org]),
  /Acceso/,
);
console.log(
  "SQL INVITATION OK: dos propietarios → retiro → reinvitación → operador; identidad/creación conservadas, auditoría renovada y reintento idempotente.",
);
// Intercalación de carrera: al preparar estaba retirado; antes de aceptar otra transacción ya lo activó como propietario.
await db.query("select set_config('request.jwt.claim.sub',$1,false)", [owner]);
await db.query("select administrar_finca($1,'remove',$2)", [org, formerOwner]);
const racingInvite = (
  await db.query(
    "select preparar_invitacion($1,'former-owner@example.test') result",
    [org],
  )
).rows[0].result;
await db.exec("reset role");
await db.query(
  "update miembros_organizacion set activo=true,rol='propietario',aceptado_en='2001-01-01',actualizado_en='2001-01-01',invitado_por=$3 where organizacion_id=$1 and usuario_id=$2",
  [org, formerOwner, outsider],
);
const activeOwner = (
  await db.query(
    "select * from miembros_organizacion where organizacion_id=$1 and usuario_id=$2",
    [org, formerOwner],
  )
).rows[0];
await db.query("select set_config('request.jwt.claim.sub',$1,false)", [
  formerOwner,
]);
await db.exec("set role authenticated");
await db.query("select aceptar_invitacion($1)", [racingInvite.id]);
assert.deepEqual(
  (
    await db.query(
      "select * from miembros_organizacion where organizacion_id=$1 and usuario_id=$2",
      [org, formerOwner],
    )
  ).rows[0],
  activeOwner,
);
await db.query("select aceptar_invitacion($1)", [racingInvite.id]);
assert.deepEqual(
  (
    await db.query(
      "select * from miembros_organizacion where organizacion_id=$1 and usuario_id=$2",
      [org, formerOwner],
    )
  ).rows[0],
  activeOwner,
);
await db.exec("reset role");
assert.equal(
  (
    await db.query("select estado from invitaciones_finca where id=$1", [
      racingInvite.id,
    ])
  ).rows[0].estado,
  "accepted",
);
console.log(
  "SQL RACE OK: propietario ya activo conserva rol y toda su auditoría; invitación aceptada e idempotente. Intercalación determinista, no dos conexiones concurrentes.",
);
// 0005: roles del piloto (D3) y privacidad de costos (D1). Finca D independiente.
await db.exec("reset role");
const migration5 = readFileSync(
  "supabase/migrations/0005_pilot_roles_cost_privacy.sql",
  "utf8",
);
await db.exec(migration5);
await db.exec(migration5);
const farmD = crypto.randomUUID(),
  adminD = crypto.randomUUID(),
  memberD = crypto.randomUUID();
await db.query(
  "insert into auth.users(id,email,email_confirmed_at) values($1,'admin-d@example.test',now()),($2,'member-d@example.test',now())",
  [adminD, memberD],
);
await db.query(
  "insert into organizaciones(id,nombre,creada_por) values($1,'Finca D',$2)",
  [farmD, adminD],
);
await db.query(
  "insert into miembros_organizacion(organizacion_id,usuario_id,rol,aceptado_en) values($1,$2,'propietario',now()),($1,$3,'operador',now())",
  [farmD, adminD, memberD],
);
const callD = async (actor, command) => {
  await db.query("select set_config('request.jwt.claim.sub',$1,false)", [
    actor,
  ]);
  return (
    await db.query("select operar_campo($1,$2::jsonb) as result", [
      farmD,
      JSON.stringify(command),
    ])
  ).rows[0].result;
};
await db.exec("set role authenticated");
const planD = crypto.randomUUID(),
  lotD = crypto.randomUUID(),
  productD = crypto.randomUUID();
const activitiesD = activities.map((a) => ({
  ...a,
  id: crypto.randomUUID(),
  inputs: [],
}));
const saveD = {
  type: "savePlan",
  clientId: planD,
  sourceId: null,
  familyId: planD,
  name: "Plan D",
  activities: activitiesD,
};
await assert.rejects(callD(memberD, saveD), /Acción del propietario/);
assert.equal((await callD(adminD, saveD)).version, 1);
const snapshotD = activitiesD.map((a, i) => ({
  ...a,
  id: crypto.randomUUID(),
  date: dates[i],
  originalDate: dates[i],
  quantities: [],
}));
const lotCommandD = {
  type: "createLot",
  clientId: lotD,
  name: "Lote D",
  areaHa: 0.3,
  plantingDate: "2026-05-24",
  variety: "Valencia",
  planId: planD,
  lotSnapshot: { activities: snapshotD },
};
await assert.rejects(
  callD(memberD, { ...lotCommandD, clientId: crypto.randomUUID() }),
  /Acción del propietario/,
);
await callD(adminD, lotCommandD);
await assert.rejects(
  callD(memberD, {
    type: "decision",
    clientId: crypto.randomUUID(),
    lotId: lotD,
    activityId: snapshotD[1].id,
    reason: "Monitoreo sin plaga",
  }),
  /Acción del propietario/,
);
// El miembro sí registra labores, productos nuevos y actividades adicionales.
await callD(memberD, {
  type: "execute",
  clientId: crypto.randomUUID(),
  lotId: lotD,
  activityId: snapshotD[2].id,
  execution: {
    id: crypto.randomUUID(),
    date: "2026-06-15",
    outcome: "completa",
    note: "",
    inputs: [],
  },
});
const productCommandD = {
  type: "product",
  clientId: crypto.randomUUID(),
  product: {
    id: productD,
    name: "Producto de campo D",
    ingredient: "Por confirmar",
    category: "Insumo",
    unit: "cc",
    dose: 100,
    doseUnit: "cc/ha",
    active: true,
  },
};
await callD(memberD, productCommandD);
await assert.rejects(
  callD(memberD, {
    ...productCommandD,
    clientId: crypto.randomUUID(),
    product: { ...productCommandD.product, dose: 200 },
  }),
  /Acción del propietario/,
);
await callD(adminD, {
  ...productCommandD,
  clientId: crypto.randomUUID(),
  product: { ...productCommandD.product, dose: 200 },
});
// Costos: ningún rol de la aplicación lee columnas financieras por la API.
for (const actor of [memberD, adminD]) {
  await db.query("select set_config('request.jwt.claim.sub',$1,false)", [
    actor,
  ]);
  for (const query of [
    "select costo_calculado from ejecucion_productos limit 1",
    "select precio_id from ejecucion_productos limit 1",
    "select costo_planificado from actividades_planificadas limit 1",
    "select precio_referencia from productos limit 1",
    "select * from ejecucion_productos limit 1",
    "select monto from costos limit 1",
    "select precio_total from precios_producto limit 1",
  ])
    await assert.rejects(db.query(query), /permission denied/, query);
}
// Las columnas que pide lib/field/repository.ts siguen disponibles.
const repository = readFileSync("lib/field/repository.ts", "utf8");
const columnList = (name) =>
  [
    ...repository
      .match(new RegExp(`const ${name} = \\[([\\s\\S]*?)\\]`))[1]
      .matchAll(/"([a-z_]+)"/g),
  ].map((m) => m[1]);
const plannedColumns = columnList("PLANNED_COLUMNS");
const productColumns = columnList("EXECUTION_PRODUCT_COLUMNS");
assert.ok(plannedColumns.length > 10 && productColumns.length > 5);
assert.equal(
  (
    await db.query(
      `select ${plannedColumns.join(",")} from actividades_planificadas where lote_id=$1`,
      [lotD],
    )
  ).rows.length,
  3,
);
await db.query(
  `select ${productColumns.join(",")} from ejecucion_productos limit 1`,
);
await db.exec("reset role");
console.log(
  "SQL 0005 OK: repetible; miembro registra labores, productos nuevos y adicionales; sólo el administrador planifica, crea lotes, decide «no requerida» y edita productos; ninguna lectura de costos por la API; columnas del repositorio disponibles.",
);
// 0006: medición del piloto y gestión de lotes y planes. Finca D (de la sección 0005).
await db.exec("reset role");
const migration6 = readFileSync(
  "supabase/migrations/0006_pilot_measurement_management.sql",
  "utf8",
);
await db.exec(migration6);
await db.exec(migration6);
await db.exec("set role authenticated");
const lotE = crypto.randomUUID();
const snapshotE = activitiesD.map((a, i) => ({
  ...a,
  id: crypto.randomUUID(),
  date: dates[i],
  originalDate: dates[i],
  quantities: [],
}));
await callD(adminD, {
  ...lotCommandD,
  clientId: lotE,
  name: "Lote E",
  lotSnapshot: { activities: snapshotE },
});
const asRoot = async (sql, params = []) => {
  await db.exec("reset role");
  const r = await db.query(sql, params);
  await db.exec("set role authenticated");
  return r.rows;
};
const exec = (actor, activityId, extra = {}) => {
  const id = crypto.randomUUID();
  return callD(actor, {
    type: "execute",
    clientId: crypto.randomUUID(),
    lotId: lotE,
    activityId,
    execution: { id, date: "2026-05-24", outcome: "completa", note: "", inputs: [], ...extra },
  }).then(() => id);
};
// Directo: el miembro registra lo suyo, con duración y hora de captura.
const captured = new Date(Date.now() - 3 * 3600 * 1000).toISOString();
const directId = await exec(memberD, snapshotE[0].id, { durationSec: 47.4, capturedAt: captured });
let [row] = await asRoot(
  "select responsable_id,registrado_por,registro_indirecto,duracion_registro_seg,capturado_en from actividades_ejecutadas where id=$1",
  [directId],
);
assert.equal(row.responsable_id, memberD);
assert.equal(row.registro_indirecto, false);
assert.equal(row.duracion_registro_seg, 47);
assert.equal(new Date(row.capturado_en).toISOString(), captured);
// Indirecto: el administrador registra lo que hizo el miembro.
const indirectId = await exec(adminD, snapshotE[1].id, { responsibleId: memberD, capturedAt: "2099-01-01T00:00:00Z" });
[row] = await asRoot("select responsable_id,registro_indirecto,capturado_en from actividades_ejecutadas where id=$1", [indirectId]);
assert.equal(row.responsable_id, memberD);
assert.equal(row.registro_indirecto, true);
assert.ok(Math.abs(new Date(row.capturado_en) - Date.now()) < 60_000, "hora de captura futura se reemplaza por ahora");
// Otra persona que no usa la app.
const extraOther = crypto.randomUUID();
await callD(memberD, {
  type: "extra",
  clientId: extraOther,
  lotId: lotE,
  activity: { ...activitiesD[2], name: "Chapia" },
  execution: { id: crypto.randomUUID(), date: "2026-06-01", outcome: "completa", note: "", inputs: [], responsibleId: null, reportedBy: "Juan (peón)" },
});
[row] = await asRoot("select responsable_id,reportado_por,registro_indirecto from actividades_ejecutadas where planificada_id=$1", [extraOther]);
assert.equal(row.responsable_id, null);
assert.equal(row.reportado_por, "Juan (peón)");
assert.equal(row.registro_indirecto, false);
await assert.rejects(
  exec(adminD, snapshotE[2].id, { responsibleId: outsider }),
  /Responsable ajeno/,
);
// Anular: el autor durante 24 h; nunca lo ajeno; el administrador siempre.
const annul = (actor, activityId, executionId, reason = "Error de registro") =>
  callD(actor, { type: "annul", clientId: crypto.randomUUID(), lotId: lotE, activityId, executionId, reason });
await assert.rejects(annul(memberD, snapshotE[1].id, indirectId), /24 horas/);
await assert.rejects(annul(memberD, snapshotE[0].id, directId, " "), /Motivo requerido/);
await asRoot("update actividades_ejecutadas set fecha_registro=now()-interval '25 hours' where id=$1", [directId]);
await assert.rejects(annul(memberD, snapshotE[0].id, directId), /24 horas/);
await annul(adminD, snapshotE[0].id, directId);
[row] = await asRoot("select eliminado_en is not null as gone, anulado_por, anulado_motivo from actividades_ejecutadas where id=$1", [directId]);
assert.deepEqual(row, { gone: true, anulado_por: adminD, anulado_motivo: "Error de registro" });
const ownId = await exec(memberD, snapshotE[0].id);
await annul(memberD, snapshotE[0].id, ownId);
// Anular el único registro de una actividad adicional la quita del lote.
const [{ id: otherExec }] = await asRoot("select id from actividades_ejecutadas where planificada_id=$1", [extraOther]);
await annul(memberD, extraOther, otherExec);
[row] = await asRoot("select eliminado_en is not null as gone from actividades_planificadas where id=$1", [extraOther]);
assert.equal(row.gone, true);
// Reprogramar una actividad (sólo administrador, con motivo y bitácora).
const reschedule = (actor, extra = {}) =>
  callD(actor, { type: "reschedule", clientId: crypto.randomUUID(), lotId: lotE, activityId: snapshotE[2].id, date: "2026-06-20", expectedDate: dates[2], reason: "Lluvia", ...extra });
await assert.rejects(reschedule(memberD), /Acción del propietario/);
await assert.rejects(reschedule(adminD, { date: dates[2] }), /fecha diferente/);
await assert.rejects(reschedule(adminD, { expectedDate: "2026-01-01" }), /La fecha cambió/);
await reschedule(adminD);
[row] = await asRoot("select fecha_programada::text d, fecha_objetivo_original::text o from actividades_planificadas where id=$1", [snapshotE[2].id]);
assert.deepEqual(row, { d: "2026-06-20", o: dates[2] });
assert.equal((await asRoot("select count(*)::int n from reprogramaciones where planificada_id=$1 and motivo='Lluvia'", [snapshotE[2].id]))[0].n, 1);
// Revertir «no requerida».
await callD(adminD, { type: "decision", clientId: crypto.randomUUID(), lotId: lotE, activityId: snapshotE[2].id, reason: "Sin plaga" });
await assert.rejects(callD(memberD, { type: "undoDecision", clientId: crypto.randomUUID(), lotId: lotE, activityId: snapshotE[2].id }), /Acción del propietario/);
await callD(adminD, { type: "undoDecision", clientId: crypto.randomUUID(), lotId: lotE, activityId: snapshotE[2].id });
[row] = await asRoot("select decision::text, decision_motivo from actividades_planificadas where id=$1", [snapshotE[2].id]);
assert.deepEqual(row, { decision: "ninguna", decision_motivo: null });
// Quitar una actividad adicional (administrador).
const extraAdmin = crypto.randomUUID();
await callD(adminD, { type: "extra", clientId: extraAdmin, lotId: lotE, activity: { ...activitiesD[2], name: "Riego" }, execution: { id: crypto.randomUUID(), date: "2026-06-02", outcome: "completa", note: "", inputs: [] } });
await assert.rejects(callD(adminD, { type: "removeExtra", clientId: crypto.randomUUID(), lotId: lotE, activityId: snapshotE[1].id, reason: "x2" }), /adicionales/);
await callD(adminD, { type: "removeExtra", clientId: crypto.randomUUID(), lotId: lotE, activityId: extraAdmin, reason: "Duplicada" });
assert.equal((await asRoot("select count(*)::int n from actividades_ejecutadas where planificada_id=$1 and eliminado_en is null", [extraAdmin]))[0].n, 0);
// Editar el lote.
await assert.rejects(callD(memberD, { type: "editLot", clientId: crypto.randomUUID(), lotId: lotE, name: "X", variety: "V", areaHa: 1 }), /Acción del propietario/);
await callD(adminD, { type: "editLot", clientId: crypto.randomUUID(), lotId: lotE, name: "Lote E norte", variety: "Señorita", areaHa: 0.45 });
[row] = await asRoot("select nombre, variedad, area_m2::int a from lotes where id=$1", [lotE]);
assert.deepEqual(row, { nombre: "Lote E norte", variedad: "Señorita", a: 4500 });
// Archivar y restaurar un lote: archivado no acepta registros y sus datos se conservan.
const historyBefore = (await asRoot("select count(*)::int n from actividades_ejecutadas where lote_id=$1", [lotE]))[0].n;
await assert.rejects(callD(memberD, { type: "archiveLot", clientId: crypto.randomUUID(), lotId: lotE, reason: "Fin" }), /Acción del propietario/);
await assert.rejects(callD(adminD, { type: "archiveLot", clientId: crypto.randomUUID(), lotId: lotE }), /Motivo requerido/);
await callD(adminD, { type: "archiveLot", clientId: crypto.randomUUID(), lotId: lotE, reason: "Ciclo terminado" });
await assert.rejects(exec(memberD, snapshotE[2].id), /.+/);
await callD(adminD, { type: "restoreLot", clientId: crypto.randomUUID(), lotId: lotE });
assert.equal((await asRoot("select count(*)::int n from actividades_ejecutadas where lote_id=$1", [lotE]))[0].n, historyBefore);
// Archivar y restaurar un plan completo (todas sus versiones).
await callD(adminD, { ...saveD, clientId: crypto.randomUUID(), sourceId: planD });
await callD(adminD, { type: "archivePlan", clientId: crypto.randomUUID(), familyId: planD, reason: "Plan viejo" });
assert.equal((await asRoot("select count(*)::int n from programas_base where familia_id=$1 and eliminado_en is not null", [planD]))[0].n, 2);
await assert.rejects(callD(adminD, { ...lotCommandD, clientId: crypto.randomUUID() }), /.+/);
[row] = await asRoot("select eliminado_en is null as visible from lotes where id=$1", [lotE]);
assert.equal(row.visible, true, "archivar un plan no toca los lotes que lo usan");
await callD(adminD, { type: "restorePlan", clientId: crypto.randomUUID(), familyId: planD });
assert.equal((await asRoot("select count(*)::int n from programas_base where familia_id=$1 and eliminado_en is null", [planD]))[0].n, 2);
await assert.rejects(callD(adminD, { type: "restorePlan", clientId: crypto.randomUUID(), familyId: planD }), /no encontrado/);
await db.exec("reset role");
console.log(
  "SQL 0006 OK: repetible; registro directo, indirecto y de otra persona con duración y hora de captura; anular propio 24 h y administrador siempre; reprogramar con bitácora; revertir no requerida; quitar adicional; editar, archivar y restaurar lotes y planes sin perder historia; motivos obligatorios; permisos.",
);
// 0007: rol técnico y cambio de roles. Finca D y lote E (secciones anteriores).
await db.exec("reset role");
const migration7 = readFileSync("supabase/migrations/0007_roles_tecnico.sql", "utf8");
await db.exec(migration7);
await db.exec(migration7);
await db.exec("set role authenticated");
const setRole = async (actor, user, role) => {
  await db.query("select set_config('request.jwt.claim.sub',$1,false)", [actor]);
  await db.query("select administrar_finca($1,'role',$2)", [farmD, `${user}:${role}`]);
};
await assert.rejects(setRole(memberD, memberD, "propietario"), /Acceso requerido/);
await assert.rejects(setRole(adminD, memberD, "jefe"), /Rol inválido/);
await assert.rejects(setRole(adminD, adminD, "operador"), /Último administrador/);
await setRole(adminD, memberD, "tecnico");
assert.equal((await asRoot("select rol::text r from miembros_organizacion where organizacion_id=$1 and usuario_id=$2", [farmD, memberD]))[0].r, "tecnico");
// El técnico planifica: versiona el plan, edita insumos existentes, mueve fechas.
const tecPlan = await callD(memberD, { ...saveD, clientId: crypto.randomUUID(), sourceId: (await asRoot("select id from programas_base where familia_id=$1 order by version desc limit 1", [planD]))[0].id });
assert.ok(tecPlan.version >= 3);
await callD(memberD, { ...productCommandD, clientId: crypto.randomUUID(), product: { ...productCommandD.product, dose: 250 } });
const freeActivity = (await asRoot("select id, fecha_programada::text d from actividades_planificadas a where lote_id=$1 and eliminado_en is null and origen='programa_base' and not exists(select 1 from actividades_ejecutadas e where e.planificada_id=a.id and e.eliminado_en is null) limit 1", [lotE]))[0];
await callD(memberD, { type: "reschedule", clientId: crypto.randomUUID(), lotId: lotE, activityId: freeActivity.id, date: "2026-08-01", expectedDate: freeActivity.d, reason: "Recomendación técnica" });
// …pero no administra lotes ni archiva planes completos.
for (const command of [
  { type: "editLot", lotId: lotE, name: "X lote", variety: "V", areaHa: 1 },
  { type: "archiveLot", lotId: lotE, reason: "No" },
  { type: "archivePlan", familyId: planD, reason: "No" },
  { ...lotCommandD },
])
  await assert.rejects(callD(memberD, { ...command, clientId: crypto.randomUUID() }), /Acción del propietario/);
// De vuelta a miembro: ya no planifica.
await setRole(adminD, memberD, "operador");
await assert.rejects(callD(memberD, { ...saveD, clientId: crypto.randomUUID(), sourceId: tecPlan.id }), /técnico o administrador/);
// Con dos administradores, uno puede pasar a técnico.
await setRole(adminD, memberD, "propietario");
await setRole(memberD, adminD, "tecnico");
await assert.rejects(setRole(memberD, memberD, "operador"), /Último administrador/);
await setRole(memberD, adminD, "propietario");
await setRole(adminD, memberD, "operador");
await db.exec("reset role");
console.log(
  "SQL 0007 OK: repetible; sólo el administrador cambia roles; rol inválido rechazado; nunca sin administrador; el técnico versiona planes, edita insumos y mueve fechas, pero no administra lotes ni archiva planes; al volver a miembro pierde la planificación.",
);
// 0008: etapas configurables del plan, heredadas entre versiones.
await db.exec("reset role");
const migration8 = readFileSync("supabase/migrations/0008_plan_stages.sql", "utf8");
await db.exec(migration8);
await db.exec(migration8);
await db.exec("set role authenticated");
const latestD = async () => (await asRoot("select id, configuracion from programas_base where familia_id=$1 order by version desc limit 1", [planD]))[0];
let before8 = await latestD();
assert.equal(before8.configuracion, null, "planes existentes quedan sin configuración");
const config = { prepStart: -45, engStart: 181, harvest: 360 };
await callD(adminD, { ...saveD, clientId: crypto.randomUUID(), sourceId: before8.id, config });
let after8 = await latestD();
assert.deepEqual(after8.configuracion, config);
await callD(adminD, { ...saveD, clientId: crypto.randomUUID(), sourceId: after8.id });
assert.deepEqual((await latestD()).configuracion, config, "la siguiente versión hereda la configuración");
await callD(adminD, { ...saveD, clientId: crypto.randomUUID(), sourceId: (await latestD()).id, config: { prepStart: 5, engStart: 181, harvest: 100 } });
assert.deepEqual((await latestD()).configuracion, config, "una configuración inválida no reemplaza la anterior");
await db.exec("reset role");
console.log("SQL 0008 OK: repetible; planes existentes intactos; configuración guardada, heredada entre versiones y validada.");
// 0009: corregir registros con historial.
await db.exec("reset role");
const migration9 = readFileSync("supabase/migrations/0009_correct_records.sql", "utf8");
await db.exec(migration9);
await db.exec(migration9);
await db.exec("set role authenticated");
const live9 = (await asRoot("select e.id, e.planificada_id a, e.registrado_por r, e.fecha_ejecucion::text d from actividades_ejecutadas e where e.lote_id=$1 and e.eliminado_en is null and e.registrado_por=$2 order by e.creado_en limit 1", [lotE, adminD]))[0];
assert.ok(live9, "hay un registro del administrador para corregir");
const fix = (actor, execution, extra = {}) => callD(actor, { type: "correct", clientId: crypto.randomUUID(), lotId: lotE, activityId: live9.a, execution, ...extra });
const base9 = { id: live9.id, date: "2026-06-10", outcome: "parcial", note: "corregido", inputs: [], responsibleId: null, reportedBy: "Ramón" };
await fix(adminD, base9, { reason: "Fecha equivocada" });
const row9 = (await asRoot("select fecha_ejecucion::text d, resultado::text o, responsable_id, reportado_por, registro_indirecto, notas from actividades_ejecutadas where id=$1", [live9.id]))[0];
assert.deepEqual([row9.d, row9.o, row9.responsable_id, row9.reportado_por, row9.registro_indirecto, row9.notas], ["2026-06-10", "parcial", null, "Ramón", true, "corregido"]);
const log9 = await asRoot("select antes, despues, motivo from correcciones_ejecucion where ejecucion_id=$1", [live9.id]);
assert.equal(log9.length, 1);
assert.equal(log9[0].antes.date, live9.d, "guarda la fecha anterior");
assert.equal(log9[0].despues.date, "2026-06-10");
assert.equal(log9[0].motivo, "Fecha equivocada");
await assert.rejects(fix(adminD, { ...base9, date: "2999-01-01" }), /futura/);
await assert.rejects(fix(memberD, { ...base9, note: "ajeno" }), /24 horas/);
// El miembro corrige su propio registro reciente.
const free9 = (await asRoot("select id from actividades_planificadas a where lote_id=$1 and eliminado_en is null and decision='ninguna' and not exists(select 1 from actividades_ejecutadas e where e.planificada_id=a.id and e.eliminado_en is null) limit 1", [lotE]))[0];
const own9 = crypto.randomUUID();
await callD(memberD, { type: "execute", clientId: crypto.randomUUID(), lotId: lotE, activityId: free9.id, execution: { id: own9, date: "2026-06-01", outcome: "completa", note: "", inputs: [] } });
await callD(memberD, { type: "correct", clientId: crypto.randomUUID(), lotId: lotE, activityId: free9.id, execution: { id: own9, date: "2026-05-30", outcome: "completa", note: "", inputs: [], responsibleId: memberD } });
assert.equal((await asRoot("select fecha_ejecucion::text d from actividades_ejecutadas where id=$1", [own9]))[0].d, "2026-05-30");
assert.equal((await asRoot("select registro_indirecto from actividades_ejecutadas where id=$1", [own9]))[0].registro_indirecto, false);
// Las correcciones se leen por miembros de la finca, pero no se escriben directo.
await db.query("select set_config('request.jwt.claim.sub',$1,false)", [memberD]);
await assert.rejects(db.query("insert into correcciones_ejecucion(organizacion_id,ejecucion_id,usuario_id,antes,despues) values($1,$2,$3,'{}','{}')", [farmD, own9, memberD]));
await db.exec("reset role");
console.log("SQL 0009 OK: repetible; corrige fecha, resultado, quién y nota con historial antes/después y motivo; rechaza fechas futuras; miembro sólo lo suyo reciente; historial no editable directo.");
// 0010: catálogo SFE de referencia y vínculo con productos.
await db.exec("reset role");
const migration10 = readFileSync("supabase/migrations/0010_catalogo_sfe.sql", "utf8");
await db.exec(migration10);
await db.exec(migration10);
await db.exec(`insert into catalogo_sfe(id,situacion,registro,marca,dosis_literal,evidencia) values
  ('P-1-1','activo','1','Producto Uno','1-2 Litros/Hectárea','B'),('F-2-1','cancelado','2','CANCELADO - Dos','1 Kg/200 L de agua','E')
  on conflict (id) do update set marca=excluded.marca`);
await db.exec("set role authenticated");
await db.query("select set_config('request.jwt.claim.sub',$1,false)", [adminD]);
assert.equal((await db.query("select count(*)::int n from catalogo_sfe")).rows[0].n, 2, "miembros leen el catálogo");
await assert.rejects(db.query("insert into catalogo_sfe(id,situacion,marca) values('X','activo','X')"));
await assert.rejects(db.query("update catalogo_sfe set marca='X'"));
// Con la privacidad de costos de 0005 (lectura por columnas), la app debe poder leer el vínculo.
await db.query("select id,nombre_comercial,catalogo_id from productos limit 1");
const linked = crypto.randomUUID();
await callD(adminD, { type: "product", clientId: crypto.randomUUID(), product: { id: linked, name: "Producto Uno finca", ingredient: "", category: "Fertilizante", unit: "L", dose: 1, doseUnit: "L/ha", active: true, catalogId: "P-1-1" } });
assert.equal((await asRoot("select catalogo_id from productos where id=$1", [linked]))[0].catalogo_id, "P-1-1");
await callD(adminD, { type: "product", clientId: crypto.randomUUID(), product: { id: linked, name: "Producto Uno finca", ingredient: "", category: "Fertilizante", unit: "L", dose: 1, doseUnit: "L/ha", active: true, catalogId: "NO-EXISTE" } });
assert.equal((await asRoot("select catalogo_id from productos where id=$1", [linked]))[0].catalogo_id, null, "un vínculo inexistente se ignora");
await callD(adminD, { type: "product", clientId: crypto.randomUUID(), product: { id: linked, name: "Producto Uno finca", ingredient: "", category: "Fertilizante", unit: "L", dose: 1, doseUnit: "L/ha", active: true } });
assert.equal((await asRoot("select catalogo_id from productos where id=$1", [linked]))[0].catalogo_id, null);
await db.exec("reset role");
console.log("SQL 0010 OK: repetible; catálogo legible por miembros y no editable; vínculo de producto guardado, inexistente ignorado y quitado.");
// 0011: actualizar un lote existente al plan nuevo.
await db.exec("reset role");
const migration11 = readFileSync("supabase/migrations/0011_sync_lot_plan.sql", "utf8");
await db.exec(migration11);
await db.exec(migration11);
await db.exec("set role authenticated");
{
  const base = (name, day) => ({ ...activities[2], id: crypto.randomUUID(), name, day, inputs: [] });
  const snap = (list) => list.map((a) => ({ ...a, id: crypto.randomUUID(), date: "2026-06-01", originalDate: "2026-06-01", quantities: [] }));
  const famS = crypto.randomUUID(), lotS = crypto.randomUUID(), v2 = crypto.randomUUID();
  const v1Acts = [base("Uno", 10), base("Dos", 20), base("Cuatro", 30)];
  await callD(adminD, { type: "savePlan", clientId: famS, sourceId: null, familyId: famS, name: "Plan S", activities: v1Acts });
  const lotSnap = snap(v1Acts);
  await callD(adminD, { type: "createLot", clientId: lotS, name: "Lote S", areaHa: 1, plantingDate: "2026-05-22", variety: "Valencia", planId: famS, lotSnapshot: { activities: lotSnap } });
  // «Uno» tiene registro y «Cuatro» se decidió no requerida: ambas se conservan.
  await callD(memberD, { type: "execute", clientId: crypto.randomUUID(), lotId: lotS, activityId: lotSnap[0].id,
    execution: { id: crypto.randomUUID(), date: "2026-06-01", outcome: "completa", note: "", inputs: [] } });
  await callD(adminD, { type: "decision", clientId: crypto.randomUUID(), lotId: lotS, activityId: lotSnap[2].id, reason: "No hizo falta" });
  const v2Acts = [base("Uno", 10), base("Tres", 25), base("Cuatro", 30)];
  await callD(adminD, { type: "savePlan", clientId: v2, sourceId: famS, familyId: famS, name: "Plan S nuevo", activities: v2Acts });
  const sync = { type: "syncLotPlan", clientId: crypto.randomUUID(), lotId: lotS, planId: v2, lotSnapshot: { activities: snap(v2Acts) } };
  await assert.rejects(callD(memberD, { ...sync, clientId: crypto.randomUUID() }), /Acción del propietario/);
  await callD(adminD, sync);
  const live = async () => (await asRoot("select nombre from actividades_planificadas where lote_id=$1 and eliminado_en is null order by nombre", [lotS])).map((r) => r.nombre);
  assert.deepEqual(await live(), ["Cuatro", "Tres", "Uno"], "se conserva lo registrado y lo decidido, se cambia lo pendiente, sin duplicar");
  assert.equal((await asRoot("select count(*)::int n from actividades_ejecutadas where lote_id=$1 and eliminado_en is null", [lotS]))[0].n, 1, "el registro sigue vigente");
  const lotRow = (await asRoot("select programa_id, plan_snapshot from lotes where id=$1", [lotS]))[0];
  assert.equal(lotRow.programa_id, v2);
  assert.equal(lotRow.plan_snapshot.version, 2);
  // Repetir (mismo clientId) o volver a sincronizar no duplica.
  await callD(adminD, sync);
  await callD(adminD, { ...sync, clientId: crypto.randomUUID(), lotSnapshot: { activities: snap(v2Acts) } });
  assert.deepEqual(await live(), ["Cuatro", "Tres", "Uno"], "repetible");
}
await db.exec("reset role");
console.log("SQL 0011 OK: repetible; sólo administrador; conserva registros, decisiones y adicionales; reemplaza pendientes; sin duplicados; lote apunta al plan nuevo.");
await db.close();
console.log(
  "SQL OK: 0003/0004 repetibles; historia intacta; A/B misma finca y C aislado; RPC y RLS reales; miembro edita planes; último admin protegido; invitaciones nuevas/existentes, duplicadas, aceptadas, canceladas, vencidas; revocación; sin costos nuevos.",
);
