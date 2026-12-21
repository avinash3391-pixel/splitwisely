export interface User {
  user_id: string;
  email: string;
  name: string;
  phone_number?: string;
  picture?: string;
  default_currency?: string;
  default_split?: string;
  upi_id?: string;
  notification_preferences?: {push_enabled?: boolean};
  is_placeholder?: boolean;
}

export interface GroupMember {
  guest?: boolean;
  inactive?: boolean;
  user_id: string;
  email: string;
  name: string;
  phone_number?: string;
}

export interface Contact {
  id: string;
  name: string;
  phoneNumbers?: { number: string; label?: string }[];
  emails?: { email: string; label?: string }[];
}

export interface Group {
  archived?: boolean;
  type?: string;
  kind?: 'friend' | 'group';
  group_id: string;
  name: string;
  members: GroupMember[];
  created_by: string;
  created_at: string;
  your_balance?: number;
  balance_currency?: string;
  your_balances?: {currency: string; balance: number}[];
  balances?: Balance[];
  simplified_debts?: SimplifiedDebt[];
}

export interface Split {
  user_id: string;
  amount: number;
  percentage?: number;
  shares?: number;
}

export interface Expense {
  expense_id: string;
  group_id: string;
  description: string;
  amount: number;
  currency: string;
  category: string;
  paid_by: string;
  payments?: {user_id: string; amount: number}[];
  split_type: string;
  splits: Split[];
  notes: string;
  created_by: string;
  created_at: string;
}

export interface Settlement {
  voided_at?: string;
  void_reason?: string;
  settlement_id: string;
  group_id: string;
  from_user: string;
  to_user: string;
  amount: number;
  currency: string;
  created_at: string;
}

export interface Activity {
  activity_id: string;
  type: string;
  group_id: string;
  description: string;
  created_by: string;
  created_by_name: string;
  created_at: string;
}

export interface Balance {
  currency: string;
  user_id: string;
  name: string;
  balance: number;
}

export interface SimplifiedDebt {
  currency: string;
  from_user: string;
  from_name: string;
  to_user: string;
  to_name: string;
  amount: number;
}

export interface UserBalance {
  currency: string;
  by_currency?: UserBalance[];
  total_owed: number;
  total_owe: number;
  net_balance: number;
  by_person: { name: string; amount: number }[];
}

export interface Currency {
  code: string;
  symbol: string;
  name: string;
}
