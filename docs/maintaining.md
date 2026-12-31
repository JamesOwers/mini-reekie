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
