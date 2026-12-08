# Pi cash-flow and PFO point planning

The main Research Workspace now presents two separate offline calculators:

- **Pi cash-flow estimate**: uses user-entered Pi-denominated revenue, discounts, tax assumption, payroll, inventory, operating expenses, and a stress reduction. Amounts are parsed into stroops for deterministic arithmetic.
- **PFO point estimate**: uses user-entered units, PFO revenue per unit, fixed PFO cost, and variable PFO cost per unit. It computes gross point revenue, total point cost, profit/loss, margin, return on cost, and break-even units.

The two units are intentionally never converted. PFO is an internal application point, not Pi or fiat. The PFO panel is local-only and does not query the wallet, reserve/deduct points, create a rental/order, or execute an agent. Both calculators are estimates; users must replace assumptions with measured or independently verified inputs before making a decision.

The PFO panel also presents starter roles for research/evidence, finance/unit-economics, builder/test, and security/release review.
