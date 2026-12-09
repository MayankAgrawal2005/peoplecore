## Summary
Describe the change and reference the relevant PeopleCore assessment(s).

## Checklists
- [ ] **Migration Review**: No destructive resets against Supabase; backward-compatible schema changes only.
- [ ] **Payroll-Rule Change**: Decimal rounding (`ROUND_HALF_UP`), idempotency, and snapshot tests verified.
- [ ] **AI Prompt / Tool Review**: No raw SQL/shell tools; confirmation gate and tenant/role isolation verified.
- [ ] **Security**: No `.env` files, secrets, or unredacted tokens committed.
