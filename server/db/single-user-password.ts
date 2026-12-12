import type { NeonQueryFunction } from '@neondatabase/serverless'

export interface SingleUserPasswordStore {
  read(ownerId: string): Promise<string | null>
  replace(
    ownerId: string,
    expected: string | null,
    next: string
  ): Promise<boolean>
}

export class NeonSingleUserPasswordStore implements SingleUserPasswordStore {
  constructor(private readonly sql: NeonQueryFunction<false, false>) {}

  async read(ownerId: string): Promise<string | null> {
    const [row] = await this.sql.query(
      'SELECT password_hash FROM single_user_passwords WHERE owner_id = $1',
      [ownerId]
    )
    return row ? (row.password_hash as string) : null
  }

  async replace(
    ownerId: string,
    expected: string | null,
    next: string
  ): Promise<boolean> {
    const rows =
      expected === null
        ? await this.sql.query(
            'INSERT INTO single_user_passwords (owner_id, password_hash) VALUES ($1, $2) ON CONFLICT DO NOTHING RETURNING owner_id',
            [ownerId, next]
          )
        : await this.sql.query(
            'UPDATE single_user_passwords SET password_hash = $3 WHERE owner_id = $1 AND password_hash = $2 RETURNING owner_id',
            [ownerId, expected, next]
          )
    return rows.length === 1
  }
}
