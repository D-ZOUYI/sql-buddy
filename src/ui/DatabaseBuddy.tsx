export interface DatabaseBuddyProps { readonly decorative?: boolean; readonly label?: string }

export const DatabaseBuddy = ({ decorative = true, label = '数据库搭子' }: DatabaseBuddyProps) => (
  <svg className="database-buddy" data-component="database-buddy" viewBox="0 0 96 96" role={decorative ? undefined : 'img'} aria-hidden={decorative || undefined} aria-label={decorative ? undefined : label} focusable="false">
    <ellipse className="database-buddy__top" cx="48" cy="21" rx="29" ry="12" />
    <path className="database-buddy__body" d="M19 21v18c0 7 13 12 29 12s29-5 29-12V21" />
    <ellipse className="database-buddy__mid" cx="48" cy="39" rx="29" ry="12" />
    <path className="database-buddy__body" d="M19 39v18c0 7 13 12 29 12s29-5 29-12V39" />
    <ellipse className="database-buddy__top" cx="48" cy="57" rx="29" ry="12" />
    <circle className="database-buddy__face" cx="38" cy="57" r="3" /><circle className="database-buddy__face" cx="58" cy="57" r="3" />
    <path className="database-buddy__smile" d="M40 66c5 4 11 4 16 0" strokeWidth="3" strokeLinecap="round" fill="none" />
    <path className="database-buddy__antenna" d="M76 18l4-7 4 7 7 4-7 4-4 7-4-7-7-4z" />
  </svg>
)
