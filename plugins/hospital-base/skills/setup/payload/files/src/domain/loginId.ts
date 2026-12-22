// 로그인 아이디 규칙. 이 프로그램은 이메일 대신 아이디로 들어온다(2026-12-07 사용자 결정).
// Supabase의 로그인은 이메일 꼴만 받는다. 그래서 아이디 뒤에 실제로는 없는 주소(@medipeople.test)를 붙여 저장한다.
// '.test'는 시험용으로 비워 둔 주소라 메일이 실제로 가지 않는다.
export const LOGIN_ID_DOMAIN = 'medipeople.test'

/** 아이디에서 고칠 곳을 찾는다. 없으면 null. */
export function loginIdProblem(id: string): string | null {
  const v = id.trim()
  if (v.length < 2 || v.length > 30) return '아이디는 2자에서 30자 사이로 정해요.'
  if (!/^[a-z0-9]+([._-][a-z0-9]+)*$/.test(v)) return '아이디는 영문 소문자와 숫자로 정해요. 가운데에는 . - _ 를 쓸 수 있어요.'
  return null
}

/** 로그인 칸에 넣은 값을 Supabase가 받는 이메일 꼴로 바꾼다. @가 들어 있으면 이메일로 보고 그대로 쓴다. */
export function toLoginEmail(input: string): string {
  const v = input.trim().toLowerCase()
  return v.includes('@') ? v : `${v}@${LOGIN_ID_DOMAIN}`
}

/** 저장된 이메일을 화면에 보여 줄 아이디로 바꾼다. 다른 프로그램에서 만든 계정은 이메일 그대로 보여 준다. */
export function toLoginId(email: string | null | undefined): string {
  const v = (email ?? '').trim().toLowerCase()
  const tail = `@${LOGIN_ID_DOMAIN}`
  return v.endsWith(tail) ? v.slice(0, -tail.length) : v
}
