# ADR-0003: Core boundary and money

Status: Accepted (2026-11-28). Amended 2026-11-28 (#20): R1 allows an offer's disclosure snapshot. Amended 2026-11-28 (#21): R1 allows a generated loan document's rendered schedule. Amended 2026-11-29 (#67): R1 allows a booking's snapshot of the schedule core returned.

## Context

Principle P2: WhiteBank Lending owns the application and decision; WhiteBank core owns the loan account once booked. Duplicated schedule or balance logic would drift from what the core books. Floating-point money is wrong for a bank.

## Decision

- R1: Lending never stores balances, repayment schedules, accruals or transactions as a system of record. Quotes and offers come from the core calculation API; post-booking views read from core (or a read-only cache with a timestamp). An offer stores the quote's summary figures (installment, total interest, total repayable, EIR) as a snapshot of what was disclosed; that snapshot is not a system of record, and the schedule is never stored as data. A generated loan document keeps the schedule as rendered text, a signed record of what was disclosed that lending never reads figures back from, so it is not a system of record either. A booking keeps the repayment schedule core returned when it created the loan account, as a read-only snapshot labelled with its provider mode and booking time; lending never computes balances or payments from it, so it is not a system of record either.
- R2: Money is `numeric` in PostgreSQL and `Decimal` (`decimal.js`) in TypeScript. Never JavaScript `number` or `float` for amounts or rates.

## Consequences

Figures shown to borrowers always match what gets booked. Lending depends on core availability for quotes; core API gaps must be closed in core, not worked around here.
