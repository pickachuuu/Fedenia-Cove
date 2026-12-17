# Reservation performance smoke test

Run `node --expose-gc tests/performance/reservations.mjs` from the repository root. The script uses local synthetic records and the application’s actual guest matcher, quote calculator, weekly calendar, confirmation generator and staff snapshot. No external requests or persistent data.

## Measurements

Local run on Node 26.15.0, macOS arm64. Times are medians of seven sequential iterations after one warm-up for each operation. Correctness assertions passed at every size.

| Bookings | Guest search (ms) | Quote (ms) | Week (ms) | Encode (ms) | JSON (MiB) | Fixture heap (MiB) |
|---:|---:|---:|---:|---:|---:|---:|
| 1,000 | 0.16 | 0.15 | 18.14 | 2.12 | 1.30 | 1.91 |
| 5,000 | 0.83 | 0.57 | 89.72 | 10.96 | 6.55 | 8.58 |
| 10,000 | 1.93 | 1.14 | 172.27 | 22.31 | 13.11 | 17.06 |

Each booking has one unique guest profile, one two-night unit, a deposit, one activity and a simulated confirmation. Twenty room types each have four units and one arrival per day. The displayed week stays constant while older bookings accumulate. The script searches for the last email address, quotes one unit, verifies every room type has two free units each night and checks the serialized reservation count.

## Findings and follow-up

- [x] Weekly availability is the slowest operation. The same visible calendar takes roughly 9.5 times longer with ten times the history. Each of the 140 room-night cells checks the reservation list. Profile filtering candidates by time and room type while preserving cleaning intervals and exclusive bookings.
- [x] The uncompressed snapshot exceeds 13 MiB at 10,000 bookings. Consider requesting only the necessary dates and loading guest communication history on demand.
- [ ] Measure actual browser interactions, compressed responses, concurrent clients, database latency and long-running memory stability before setting capacity targets.

Heap is the difference in Node heap usage before and after fixture creation with forced garbage collection. It excludes transient allocation peaks, browser memory and JSON buffers. Encoding includes staff projection and JSON serialization. Parsing is outside the timed section. These synthetic measurements do not establish live throughput or a maximum booking count.
