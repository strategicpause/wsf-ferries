# wsf-ferries

The words used for Washington State Ferries schedules in this library: a rider picks where they leave from, where they're going and which day, and gets the times boats leave.

## Language

**Terminal**:
A ferry dock that sailings leave from and arrive at, known by its WSF name. "Vashon" is the north-end Vashon Island terminal. "Tahlequah" is the south-end terminal on the same island.
_Avoid_: dock, port, island

**Route**:
A WSF service linking two or more **Terminals**, run in both directions, such as Fauntleroy–Vashon. The Anacortes / San Juan Islands route links five.
_Avoid_: line, run

**Terminal pair**:
A departing **Terminal** and an arriving **Terminal** that a **Route** links, in that direction. Fauntleroy → Vashon is a pair. Fauntleroy → Tahlequah is not.
_Avoid_: connection, combo

**Sailing**:
One scheduled departure from one **Terminal** toward another, on a named vessel.
_Avoid_: trip, departure, run, boat

**Sailing note**:
WSF's own text attached to a **Sailing** to warn about something unusual, such as "Via Fauntleroy, crossing time approximately 50 minutes."
_Avoid_: annotation, comment

**Sailing day**:
The service day a **Sailing** belongs to, named by its calendar date in Pacific time. It can run past midnight: a 1:05 am departure belongs to the previous day.
_Avoid_: date, trip date

**Schedule**:
Every **Sailing** for one **Terminal pair** on one **Sailing day**.
_Avoid_: timetable, sailings list
