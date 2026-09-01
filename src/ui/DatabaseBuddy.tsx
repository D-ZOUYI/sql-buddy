export interface DatabaseBuddyProps { readonly decorative?: boolean; readonly label?: string }

export const DatabaseBuddy = ({ decorative = true, label = '数据库搭子' }: DatabaseBuddyProps) => (
  <svg className="database-buddy" data-component="database-buddy" viewBox="0 0 96 96" role={decorative ? undefined : 'img'} aria-hidden={decorative || undefined} aria-label={decorative ? undefined : label} focusable="false">
    <ellipse cx="48" cy="21" rx="29" ry="12" fill="#1FD1C2" />
    <path d="M19 21v18c0 7 13 12 29 12s29-5 29-12V21" fill="#6D4AFF" />
    <ellipse cx="48" cy="39" rx="29" ry="12" fill="#8A72FF" />
    <path d="M19 39v18c0 7 13 12 29 12s29-5 29-12V39" fill="#6D4AFF" />
    <ellipse cx="48" cy="57" rx="29" ry="12" fill="#1FD1C2" />
    <circle cx="38" cy="57" r="3" fill="#201A3D" /><circle cx="58" cy="57" r="3" fill="#201A3D" />
    <path d="M40 66c5 4 11 4 16 0" stroke="#201A3D" strokeWidth="3" strokeLinecap="round" fill="none" />
    <path d="M76 18l4-7 4 7 7 4-7 4-4 7-4-7-7-4z" fill="#FFB83E" />
  </svg>
)
