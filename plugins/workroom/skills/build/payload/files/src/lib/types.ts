// 화면이 함께 쓰는 자료의 모양

/** 로그인한 사람 */
export interface Me {
  userId: string
  email: string
  /** 화면에 보여 줄 아이디(이메일에서 @ 뒤를 뗀 것) */
  loginId: string
}
