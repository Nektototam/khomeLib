export type UserSummary = {
  id: string;
  username: string;
  is_admin: boolean;
  is_active: boolean;
  last_login_at: string | null;
};

export type AuthSessionResponse = {
  user: UserSummary;
};
