// 로그인: Better Auth를 쓰고, 계정과 세션은 Supabase의 app_ 표에 저장합니다.
// 고친 뒤에는 npm run build로 auth.js를 다시 만드세요.
import { betterAuth } from 'better-auth/minimal';
import { createAdapterFactory } from 'better-auth/adapters';
import { username } from 'better-auth/plugins/username';

export const FIRST_ID = 'ai_testid';
export const FIRST_PASSWORD = 'ai_testpw';

const OPERATORS = { eq: 'eq', ne: 'neq', lt: 'lt', lte: 'lte', gt: 'gt', gte: 'gte' };

// Better Auth의 검색 조건을 Supabase 주소 형식으로 바꿉니다.
export function toQuery(where = [], extra = {}) {
  const query = new URLSearchParams();
  for (const { field, value, operator = 'eq', connector, mode } of where) {
    if ((connector === 'OR' && where.length > 1) || mode === 'insensitive') throw new Error('지원하지 않는 검색 조건입니다.');
    if (value === null && (operator === 'eq' || operator === 'ne')) query.append(field, operator === 'eq' ? 'is.null' : 'not.is.null');
    else if (operator === 'in') query.append(field, `in.(${value.map((v) => `"${String(v).replace(/["\\]/g, '\\$&')}"`).join(',')})`);
    else if (OPERATORS[operator]) query.append(field, `${OPERATORS[operator]}.${value instanceof Date ? value.toISOString() : value}`);
    else throw new Error(`지원하지 않는 검색 조건입니다: ${operator}`);
  }
  for (const [k, v] of Object.entries(extra)) if (v !== undefined) query.append(k, v);
  return query.toString();
}

// table(method, 표 이름, 검색 조건, 내용) => 해당하는 줄 목록
const supabaseAdapter = (table) => createAdapterFactory({
  config: { adapterId: 'supabase-rest', adapterName: 'Supabase REST', supportsDates: false },
  adapter: () => {
    // 조건 없는 수정·삭제로 표 전체가 바뀌지 않게 합니다.
    const target = (where) => {
      if (!where?.length) throw new Error('조건 없이 수정하거나 삭제할 수 없습니다.');
      return toQuery(where);
    };
    return {
      create: async ({ model, data }) => (await table('POST', model, '', data))[0],
      findOne: async ({ model, where }) => (await table('GET', model, toQuery(where, { limit: 1 })))[0] ?? null,
      findMany: ({ model, where, limit, offset, sortBy }) => table('GET', model, toQuery(where, {
        order: sortBy && `${sortBy.field}.${sortBy.direction}`, limit, offset,
      })),
      count: async ({ model, where }) => (await table('GET', model, toQuery(where, { select: 'id' }))).length,
      update: async ({ model, where, update }) => (await table('PATCH', model, target(where), update))[0] ?? null,
      updateMany: async ({ model, where, update }) => (await table('PATCH', model, target(where), update)).length,
      delete: async ({ model, where }) => { await table('DELETE', model, target(where)); },
      deleteMany: async ({ model, where }) => (await table('DELETE', model, target(where))).length,
    };
  },
});

export function createAuth({ table, secret, baseURL, secure }) {
  const auth = betterAuth({
    baseURL,
    secret,
    database: supabaseAdapter(table),
    plugins: [username()],
    emailAndPassword: { enabled: true, disableSignUp: true, minPasswordLength: 8, maxPasswordLength: 128 },
    user: { modelName: 'app_users' },
    // 화면을 열 때마다 DB를 여러 번 읽지 않도록 로그인 확인 결과를 1분 동안 서명된 쿠키에 담아 둡니다.
    session: { modelName: 'app_sessions', cookieCache: { enabled: true, maxAge: 60 } },
    account: { modelName: 'app_accounts' },
    verification: { modelName: 'app_verifications' },
    // 같은 주소에서 온 요청만 받습니다. 주소 자체는 서버가 먼저 확인합니다.
    trustedOrigins: (request) => (request ? [new URL(request.url).origin] : []),
    rateLimit: {
      enabled: true,
      customRules: { '/sign-in/username': { window: 60, max: 10 }, '/change-password': { window: 60, max: 10 } },
    },
    advanced: { useSecureCookies: secure, ipAddress: { ipAddressHeaders: ['x-client-ip'] } },
    telemetry: { enabled: false },
    logger: { level: 'error' },
  });

  // 비밀번호가 하나도 없을 때만 처음 계정을 만듭니다.
  async function ensureFirstAccount() {
    const { adapter, internalAdapter, password } = await auth.$context;
    if ((await adapter.findMany({ model: 'account', limit: 1 })).length) return;
    const user = await adapter.findOne({ model: 'user', where: [{ field: 'username', value: FIRST_ID }] })
      ?? await internalAdapter.createUser({ name: FIRST_ID, username: FIRST_ID, email: `${FIRST_ID}@example.invalid`, emailVerified: true });
    await internalAdapter.linkAccount({ userId: user.id, accountId: user.id, providerId: 'credential', password: await password.hash(FIRST_PASSWORD) });
  }

  return {
    handler: auth.handler,
    ensureFirstAccount,
    getSession: (headers) => auth.api.getSession({ headers, returnHeaders: true }),
  };
}
