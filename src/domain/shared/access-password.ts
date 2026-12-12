export const ACCESS_PASSWORD_MIN_LENGTH = 10
export const ACCESS_PASSWORD_RULE =
  '新密码至少 10 个字符，并包含至少一个英文字母和一个数字。'

export function hasRequiredPasswordCharacters(value: string): boolean {
  return /[A-Za-z]/.test(value) && /[0-9]/.test(value)
}
