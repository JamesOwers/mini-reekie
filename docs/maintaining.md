# Editorial and data standards

- Geography: Edinburgh and nearby publicly accessible places such as Musselburgh; public transport is the default. Initial ages 0–6.
- Venue, activity, occurrences and festival editions are separate identities. A festival span must not be substituted for a session date. Retain elapsed occurrences, hide them from spontaneous recommendations.
- Price unknown is not free; age unknown is not all ages. Record age in months, price in GBP, time in Europe/London with an explicit offset for dated sessions.
- Distinguish standing attractions, drop-ins, separately booked sessions and term courses. Do not state a session is available without evidence; bookings can sell out.
- Store primary and official URLs, review dates and specific evidence. Preserve uncertainty and conflicts. Respect source terms and request rates. Write original concise summaries.
- Personal reviews and star ratings are supplied by the curator. Never guess stars from comments. Only confirmed first-hand activities get the personally tried marker; separate partial visits and unvisited options.
- Do not publish children's photos, names, home locations, private schedules or personal data. Use only authorized images with recorded attribution.
- Validate geocodes against a source and avoid precise coordinates inferred from an area. Map only verified pins. Record accessibility from evidence.

## Age suitability

Record inclusive bounds in completed months. For example, ages 3–12 cover months 36 through 155. Omit a bound for an open end and omit the range when unknown.

- Use `practical_age` for dated, first-hand curator guidance with a note.
- Use `provider_age` for recommended ages and `admission_age` for mandatory limits. Link each claim to an activity source.
- Filter by practical ages first, then provider guidance, then the existing unverified `min_age_months` and `max_age_months`. Keep unknowns visible. Always apply admission limits independently.
- When verifying a legacy range, preserve the evidence and replace it with the appropriate sourced claim. Never infer an admission rule from a recommendation.

## Opening hours

Record venue hours on the venue. Use activity hours and a specific label when a facility such as soft play runs different hours. Keep classes, booked sessions and dated events in their own schedules. Building access does not establish availability.

Use Edinburgh local time, weekday names Mon–Sun and ordered HH:MM-HH:MM intervals. For a split day, give each interval separately. Only open days have intervals. Closed, appointment and unknown are distinct. Both dates of a seasonal override are inclusive. Missing days are unknown. Link each rule to a reviewed source on the same record.

The daily monitor checks provider pages for changes, flags hours due for review after 90 days and warns a week before a seasonal-only calendar ends. Static festive PDFs provide evidence for fixed dates. Check new seasonal notices on the monitored venue pages before extending coverage.

## Providers and programmes

Look up a stable ID in `groups` before creating a new one. Keep IDs when names change.
The optional `provider_id` replaces the former organiser string. Set `programme_id`
for a shared programme or festival. Each festival edition uses the festival group's
ID as its `festival_id`. Leave unverified links unset.

For example, filter activities by `provider_id == "edinburgh-libraries"` for
the council's activities, or `programme_id == "bookbug"` for sessions across
providers. Explore searches both names alongside the venue and activity.
Choose Any time to include term courses and sessions outside today's schedule.

Keep the venue, evidence and timetable on each listing. Groups have no map pin.
When reviewing daily source changes, match the provider, programme and venue
before updating an existing schedule. Keep the listing ID for shared links.

## Weekly lessons without published term dates

Keep one listing per programme and pool. Use the weekly slot's optional `label`
for the class level and age guidance. Leave unpublished term boundaries unset.
The daily refresh requests a review once a timetable source is 30 days old,
even if a dynamic booking page has the same HTML. Open the provider's booking
calendar, expand the days at each pool, and compare levels and times before
advancing the source's `reviewed` date. Ignore fluctuating seat counts.

## Programmes awaiting performances

Keep Big Ears, Little Ears and the Children's Festival searchable by their
original IDs under Any time. Check the linked programme pages when the daily
monitor flags changes. An unchanged page does not confirm a performance.
For each confirmed Edinburgh show, link a venue-specific listing to the same
programme and attach the edition ID to its dated occurrences where applicable.
Never use the festival's full date range as a performance schedule.
