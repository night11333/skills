// 로그인 아이디 규칙. 이 프로그램은 이메일 대신 아이디로 들어온다.
// Supabase의 로그인은 이메일 꼴만 받는다. 그래서 아이디 뒤에 실제로는 없는 주소(@workroom.test)를 붙여 저장한다.
// '.test'는 시험용으로 비워 둔 주소라 메일이 실제로 가지 않는다.
export const LOGIN_ID_DOMAIN = 'workroom.test'

/** 로그인 칸에 넣은 값을 Supabase가 받는 이메일 꼴로 바꾼다. @가 들어 있으면 이메일로 보고 그대로 쓴다. */
export function toLoginEmail(input: string): string {
  const v = input.trim().toLowerCase()
  return v.includes('@') ? v : `${v}@${LOGIN_ID_DOMAIN}`
}

/** 저장된 이메일을 화면에 보여 줄 아이디로 바꾼다. */
export function toLoginId(email: string | null | undefined): string {
  const v = (email ?? '').trim().toLowerCase()
  const tail = `@${LOGIN_ID_DOMAIN}`
  return v.endsWith(tail) ? v.slice(0, -tail.length) : v
}
