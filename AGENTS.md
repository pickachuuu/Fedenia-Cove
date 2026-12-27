# Repository instructions

Read the [PMS foundation and reservations plan](docs/booking-system-plan.md) before changing Operations, reservations on the resort website, or related Supabase Edge Functions and migrations. Use the [MVP roadmap](docs/pms-mvp-plan.md) for build order and the [system map](docs/pms-system-map.md) for application boundaries. These plans supersede earlier proposals and process diagrams.

- Build `apps/operations` first with Reservations as the first PMS module. Admins and employees sign in through one staff portal, and Edge Functions enforce property membership and permissions on every staff action.
- Add guest self-service booking to `apps/website` in a later phase. Both booking channels use the same Supabase reservation and inventory logic.
- Keep UI primitives, components, and hooks in the app that uses them. Extract them into a shared workspace when multiple apps need them.
- For Operations UI, check the [HeroUI React component catalog](https://heroui.com/en/docs/react/components) first. Use HeroUI components directly whenever they meet the need. When a component is missing, compose available HeroUI primitives and match its theme tokens, variants, interaction states, and keyboard behavior.
- Give action buttons a visible outline or filled background in their default state. Never style a button as underlined text alone.
- On the resort website, never add an underline on hover. Use color or background changes for hover feedback.
- Choose CRUD button icons that convey the specific action or record. Use a compose icon for starting a conversation or a calendar with a marked date for creating a reservation. Reserve a standalone plus for adding an item to an existing list or increasing a quantity.
- Use the Fedenia Cove Santorini palette in Operations. Pair Santorini blue (`#1256A0`) with white (`#FFFFFF`), using the white brand mark on a blue background. Use flat surfaces and place decorative icons directly on them. Reserve icon button backgrounds for interactive controls and use a straight underline for active tabs.
- Use the system sans-serif font throughout the Operations dashboard, including headings, navigation, and metrics.
- Implement only the slice requested for the current task.

## Supabase access

For authorized Supabase work, use the existing `SUPABASE_ACCESS_TOKEN`. The main checkout stores it in the ignored `.env.supabase.local`, which linked worktrees do not inherit. If the variable is unset, load it in a subshell with `set -a` and `source "$(git rev-parse --path-format=absolute --git-common-dir)/../.env.supabase.local"` before running the CLI. Verify the target project against the app configuration. Try this token before asking for a login. Never print the token, commit it, or expose it to the browser.
