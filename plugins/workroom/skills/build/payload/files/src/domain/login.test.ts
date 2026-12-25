// 로그인 아이디와 비밀번호 규칙 시험
import { describe, expect, it } from 'vitest'
import { LOGIN_ID_DOMAIN, toLoginEmail, toLoginId } from './loginId'
import { passwordProblem } from './password'

describe('로그인 아이디', () => {
  it('아이디 뒤에 @workroom.test 를 붙여 이메일 꼴로 만든다', () => {
    expect(LOGIN_ID_DOMAIN).toBe('workroom.test')
    expect(toLoginEmail('owner')).toBe('owner@workroom.test')
    expect(toLoginEmail('  Owner ')).toBe('owner@workroom.test')
  })

  it('@ 가 들어 있으면 그대로 쓴다', () => {
    expect(toLoginEmail('me@example.com')).toBe('me@example.com')
  })

  it('이메일을 보여 줄 아이디로 바꾼다', () => {
    expect(toLoginId('owner@workroom.test')).toBe('owner')
    expect(toLoginId('me@example.com')).toBe('me@example.com')
    expect(toLoginId(null)).toBe('')
  })
})

describe('비밀번호 규칙', () => {
  it('8자 이상이고 글자와 숫자를 섞어야 한다', () => {
    expect(passwordProblem('abc12345')).toBeNull()
    expect(passwordProblem('abc123')).not.toBeNull()
    expect(passwordProblem('abcdefgh')).not.toBeNull()
    expect(passwordProblem('12345678')).not.toBeNull()
    expect(passwordProblem('abc 12345')).not.toBeNull()
  })
})
