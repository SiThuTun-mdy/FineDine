/** Layout and limits of the restaurant onboarding workbook. */

export const ONBOARDING_LIMITS = {
  fileBytes: 1024 * 1024,
  unpackedBytes: 20 * 1024 * 1024,
  categories: 50,
  menuItems: 500,
  tables: 200,
  staff: 50,
  imageBytes: 2 * 1024 * 1024,
} as const;

export const ONBOARDING_SHEETS = {
  Restaurant: ['name', 'email', 'phone', 'address', 'description', 'tax_percent', 'default_language', 'logo_file'],
  Categories: ['name', 'name_my', 'sort_order', 'active'],
  MenuItems: ['category', 'name', 'name_my', 'price', 'description', 'description_my', 'available', 'sort_order', 'image_file'],
  Tables: ['table_number', 'name', 'capacity', 'active'],
  Staff: ['email', 'full_name', 'role', 'phone'],
} as const;

export type OnboardingSheet = keyof typeof ONBOARDING_SHEETS;

/** Role names used in the workbook, mapped to database roles. */
export const ONBOARDING_ROLES = {
  owner: 'restaurant_owner',
  manager: 'manager',
  cashier: 'cashier',
  waiter: 'waiter',
  kitchen: 'kitchen_staff',
} as const;

export type OnboardingIssueCode =
  | 'file_too_large'
  | 'not_xlsx'
  | 'missing_sheet'
  | 'unknown_column'
  | 'missing_column'
  | 'formula'
  | 'required'
  | 'too_long'
  | 'invalid_email'
  | 'invalid_number'
  | 'price_range'
  | 'invalid_yes_no'
  | 'invalid_language'
  | 'invalid_role'
  | 'too_many_rows'
  | 'one_restaurant_row'
  | 'duplicate'
  | 'unknown_category'
  | 'burmese_required'
  | 'owner_required'
  | 'table_required'
  | 'email_in_use'
  | 'already_exists'
  | 'unknown_id'
  | 'table_number_locked'
  | 'email_locked'
  | 'role_locked'
  | 'stale'
  | 'wrong_restaurant'
  | 'image_missing'
  | 'image_type'
  | 'image_too_large'
  | 'image_name_clash'
  | 'image_unused'
  | 'no_cashier'
  | 'no_waiter'
  | 'no_kitchen'
  | 'name_in_use';

export interface OnboardingIssue {
  sheet: OnboardingSheet | null;
  row: number | null;
  column: string | null;
  code: OnboardingIssueCode;
  value?: string;
}

export interface OnboardingChange {
  sheet: OnboardingSheet;
  action: 'add' | 'change';
  label: string;
  fields: { field: string; from: string; to: string }[];
}
