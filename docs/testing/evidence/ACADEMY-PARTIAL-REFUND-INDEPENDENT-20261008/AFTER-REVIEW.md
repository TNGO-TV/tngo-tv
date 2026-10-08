# Independent Academy projection correction review

Root correction: 5fe39c7c8b86bc016c3b44942967c9d67a2d628b

The same three actual migrated-SQLite webhook/source-to-projection scenarios now pass with the corrected expected results (projection-after-probe.mjs/.tap, 3/3). A partial refund before first projection is held as NATIVE_PARTIALLY_REFUNDED, an already prepared projection retains its original source while recording the current partial source as held, and a cumulative full refund after partial refunds is held as NATIVE_NOT_PAID. The paired optional refund fields now pass the exact source validator; legacy source shapes remain supported.

The before-reproduction 3/3 log means the defect was reproduced, not that the former behavior was acceptable. This receipt closes that concrete parser/projection defect. It does not claim native invoice posting or credit-note creation. Those native operations remain separate implementation work. Generic publication/other enum categories are not independent checkout adapters. Actual identified money-producing adapters are Academy courses, Creator subscriptions, merchandise (including books), bookings and advertising.
