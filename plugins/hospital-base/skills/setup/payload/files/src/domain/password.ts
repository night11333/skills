// 비밀번호 규칙: 8자 이상, 글자와 숫자를 섞는다.
// 화면과 서버 함수(supabase/functions/medipeople-admin-users)가 같은 규칙을 쓴다. 고치면 두 곳을 함께 고친다.

export function passwordProblem(pw: string): string | null {
  if (pw.length < 8) return '비밀번호는 8자 이상으로 정해요.'
  if (!/[0-9]/.test(pw)) return '비밀번호에 숫자를 하나 이상 넣어요.'
  if (!/[^0-9\s]/.test(pw)) return '비밀번호에 글자를 하나 이상 넣어요.'
  if (/\s/.test(pw)) return '비밀번호에는 빈칸을 넣을 수 없어요.'
  return null
}
