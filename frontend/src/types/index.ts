export interface User {
  user_id: string;
  email: string;
  name: string;
  picture?: string;
  default_currency?: string;
}

export interface GroupMember {
  user_id: string;
  email: string;
  name: string;
}

export interface Group {
  group_id: string;
  name: string;
  members: GroupMember[];
  created_by: string;
  created_at: string;
  your_balance?: number;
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
  split_type: string;
  splits: Split[];
  notes: string;
  created_by: string;
  created_at: string;
}

export interface Settlement {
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
  user_id: string;
  name: string;
  balance: number;
}

export interface SimplifiedDebt {
  from_user: string;
  from_name: string;
  to_user: string;
  to_name: string;
  amount: number;
}

export interface UserBalance {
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
