import Foundation
import Capacitor
import EventKit
import UIKit

/**
 * Reads the calendars already on this iPhone or iPad (EventKit) for the one-time Apple Calendar
 * import (#160, plan 2026-12-09). The JS side is `src/services/native/deviceCalendarPlugin.ts`;
 * its types are the CONTRACT this file serialises to, and the adapter
 * (`src/utils/calendar/device/deviceEventsToIcsEvents.ts`) validates every record it is handed.
 *
 * READ-ONLY BY DESIGN. There is no write method. Nothing is ever saved through the store, so
 * nothing in the person's calendar is created, changed or deleted.
 *
 * DELIBERATELY DUMB: read, serialise, return. Every decision (rebuilding a series and its
 * skipped and moved occurrences, zones, identity, refusals) is made in TypeScript, where it is
 * unit-tested. There is no Swift test target, and this file first compiles in CI.
 *
 * WHAT CROSSES THE BRIDGE: title, notes, location, times, zone, status, repeat rules and
 * identifiers. Never attendees, organiser, URL, alarms or structured location.
 *
 * THE STORE. Permission is always read from the static `EKEventStore.authorizationStatus(for:)`,
 * never from an instance. The instance is created on first use and REPLACED after every
 * permission request, because one created before the grant can return nothing on iOS 15 and 16.
 * Every use of it runs on `storeQueue`, a private serial queue. That also keeps the synchronous
 * `events(matching:)` off the main thread and off Capacitor's shared plugin queue, which every
 * other plugin call waits on.
 *
 * iOS-ONLY BY DESIGN, like StoreReviewPlugin: there is no `DeviceCalendarPlugin.java`, and the
 * JS gates every call on `isDeviceCalendarPlatform()`. An iPhone app running on a Mac answers
 * `unavailable`.
 *
 * Rejects with a code, repeated as the message: `not-authorized`, `unavailable`,
 * `no-calendars`, `read-failed`, `settings-failed`.
 */
@objc(DeviceCalendarPlugin)
public class DeviceCalendarPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "DeviceCalendarPlugin"
    public let jsName = "DeviceCalendar"
    public let pluginMethods: [CAPPluginMethod] = [
        // A new @objc func that is NOT listed here is invisible to Capacitor and rejects as
        // not-implemented. Anything added below must be added here in the same edit.
        CAPPluginMethod(name: "status", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "requestAccess", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "listCalendars", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "readEvents", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "openSettings", returnType: CAPPluginReturnPromise)
    ]

    /// `DeviceCalendarStatus` in the JS contract. The raw values cross the bridge.
    private enum Access: String {
        case notDetermined, granted, denied, restricted, writeOnly, unavailable
    }

    /// Caps handed in by `readEvents`.
    private struct ReadLimits {
        let maxRecords: Int
        let maxTextChars: Int
    }

    /// One occurrence EventKit returned, with its dates already unwrapped.
    private struct Occurrence {
        let event: EKEvent
        let start: Date
        let end: Date
    }

    /// The non-detached occurrences of one repeating event, in start order.
    private struct SeriesGroup {
        /// The first non-detached occurrence read: the source of every field except the start.
        let template: Occurrence
        var starts: [Date]
    }

    /// `predicateForEvents` silently shortens any span longer than four years to the first four,
    /// which would return a read that looks complete and is not. Refused instead.
    private static let maxSpanMs: Double = 1461 * 86_400 * 1000

    private let storeQueue = DispatchQueue(label: "family.beanies.app.device-calendar", qos: .userInitiated)

    /// Only ever touched on `storeQueue`.
    private var store: EKEventStore?

    // MARK: - status / requestAccess

    @objc func status(_ call: CAPPluginCall) {
        call.resolve(["status": Self.access().rawValue])
    }

    /**
     * Shows the system prompt when the status is `notDetermined`; otherwise resolves the status
     * as it stands. Full access is requested: on iOS 17 and later write-only access cannot read.
     * The answer is the status AFTER the prompt; an error from the request itself (a missing
     * usage string, for one) shows up as the refusal it causes.
     */
    @objc func requestAccess(_ call: CAPPluginCall) {
        storeQueue.async {
            let before = Self.access()
            guard before == .notDetermined else {
                call.resolve(["status": before.rawValue])
                return
            }
            // Held in `store` while the prompt is up, so it outlives the request.
            let requester = self.currentStore()
            if #available(iOS 17.0, *) {
                requester.requestFullAccessToEvents { _, _ in self.finishRequest(call) }
            } else {
                requester.requestAccess(to: .event) { _, _ in self.finishRequest(call) }
            }
        }
    }

    private func finishRequest(_ call: CAPPluginCall) {
        storeQueue.async {
            // A store created before the grant can return nothing on iOS 15 and 16.
            self.store = EKEventStore()
            call.resolve(["status": Self.access().rawValue])
        }
    }

    // MARK: - listCalendars

    /// Every EVENT calendar on the device (reminder lists excluded), Birthdays included: the JS
    /// decides what is offered.
    @objc func listCalendars(_ call: CAPPluginCall) {
        storeQueue.async {
            if let refusal = Self.readRefusal() {
                call.reject(refusal, refusal)
                return
            }
            var calendars: [[String: Any]] = []
            for calendar in self.currentStore().calendars(for: .event) {
                calendars.append(Self.calendarRecord(calendar))
            }
            call.resolve(["calendars": calendars])
        }
    }

    // MARK: - readEvents

    /**
     * Reads the chosen calendars over `[startMs, endMs)` and resolves
     * `{ records, truncated, missingCalendars }`.
     *
     * EventKit returns OCCURRENCES, not series. A detached (moved or edited) occurrence becomes
     * an `event` record carrying its original start; the other occurrences of a repeating event
     * are grouped by `eventIdentifier` into ONE `series` record listing their starts; everything
     * else is a one-off `event` record. `isDetached` is tested first, because a detached
     * occurrence may report no recurrence rules of its own.
     */
    @objc func readEvents(_ call: CAPPluginCall) {
        let requested = call.getArray("calendarIds", String.self) ?? []
        guard let startMs = Self.number(call, "startMs"),
              let endMs = Self.number(call, "endMs"),
              let maxRecords = Self.number(call, "maxRecords"),
              let maxTextChars = Self.number(call, "maxTextChars"),
              endMs > startMs,
              endMs - startMs <= Self.maxSpanMs else {
            call.reject("read-failed", "read-failed")
            return
        }
        let limits = ReadLimits(maxRecords: Self.whole(maxRecords), maxTextChars: Self.whole(maxTextChars))
        let start = Date(timeIntervalSince1970: startMs / 1000)
        let end = Date(timeIntervalSince1970: endMs / 1000)

        storeQueue.async {
            if let refusal = Self.readRefusal() {
                call.reject(refusal, refusal)
                return
            }
            let store = self.currentStore()

            var calendars: [EKCalendar] = []
            var seen = Set<String>()
            var missing = 0
            for id in requested where seen.insert(id).inserted {
                if let calendar = store.calendar(withIdentifier: id), calendar.allowedEntityTypes.contains(.event) {
                    calendars.append(calendar)
                } else {
                    missing += 1
                }
            }
            guard !calendars.isEmpty else {
                call.reject("no-calendars", "no-calendars")
                return
            }

            let predicate = store.predicateForEvents(withStart: start, end: end, calendars: calendars)
            let events = store.events(matching: predicate)
            let result = Self.serialise(events, store: store, limits: limits)
            call.resolve([
                "records": result.records,
                "truncated": result.truncated,
                "missingCalendars": missing
            ])
        }
    }

    // MARK: - openSettings

    /// Opens this app's page in iOS Settings. UIKit work, so it runs on the main actor.
    @objc func openSettings(_ call: CAPPluginCall) {
        Task { @MainActor in
            guard let url = URL(string: UIApplication.openSettingsURLString) else {
                call.reject("settings-failed", "settings-failed")
                return
            }
            UIApplication.shared.open(url, options: [:]) { opened in
                if opened {
                    call.resolve()
                } else {
                    call.reject("settings-failed", "settings-failed")
                }
            }
        }
    }

    // MARK: - Permission

    /// The store, created on first use. Only call on `storeQueue`.
    private func currentStore() -> EKEventStore {
        if let existing = store {
            return existing
        }
        let created = EKEventStore()
        store = created
        return created
    }

    private static func access() -> Access {
        if ProcessInfo.processInfo.isiOSAppOnMac {
            return .unavailable
        }
        let status = EKEventStore.authorizationStatus(for: .event)
        if #available(iOS 17.0, *) {
            if status == .fullAccess {
                return .granted
            }
            if status == .writeOnly {
                return .writeOnly
            }
        } else if status == .authorized {
            // The pre-iOS 17 grant (the same raw value as `.fullAccess`).
            return .granted
        }
        switch status {
        case .notDetermined:
            return .notDetermined
        case .restricted:
            return .restricted
        default:
            // `.denied`, and any status a later iOS adds: neither can read.
            return .denied
        }
    }

    /// The rejection code when the current permission cannot read, or nil when it can.
    private static func readRefusal() -> String? {
        switch access() {
        case .granted:
            return nil
        case .unavailable:
            return "unavailable"
        default:
            return "not-authorized"
        }
    }

    // MARK: - Calendars

    private static func calendarRecord(_ calendar: EKCalendar) -> [String: Any] {
        let id: String? = calendar.calendarIdentifier
        let title: String? = calendar.title
        let source: EKSource? = calendar.source
        let color: CGColor? = calendar.cgColor
        var record: [String: Any] = [:]
        record["id"] = id ?? ""
        record["title"] = title ?? ""
        record["account"] = source?.title ?? ""
        record["accountKind"] = sourceKindWord(source?.sourceType)
        record["kind"] = calendarKindWord(calendar)
        if let hex = hexColor(color) {
            record["colorHex"] = hex
        } else {
            record["colorHex"] = NSNull()
        }
        return record
    }

    private static func sourceKindWord(_ type: EKSourceType?) -> String {
        guard let type = type else {
            return "other"
        }
        switch type {
        case .local:
            return "local"
        case .exchange:
            return "exchange"
        case .calDAV:
            return "caldav"
        case .mobileMe:
            return "mobileme"
        case .subscribed:
            return "subscribed"
        case .birthdays:
            return "birthdays"
        default:
            return "other"
        }
    }

    /// `.subscription` covers only a feed subscribed on the device itself. One subscribed
    /// through an account (an iCloud sports or school feed) reports the account's type with
    /// `isSubscribed` set, so both are read.
    private static func calendarKindWord(_ calendar: EKCalendar) -> String {
        if calendar.type == .birthday {
            return "birthday"
        }
        if calendar.type == .subscription || calendar.isSubscribed {
            return "subscribed"
        }
        return "normal"
    }

    /// `#RRGGBB` in sRGB, or nil when the colour has no RGB reading.
    private static func hexColor(_ color: CGColor?) -> String? {
        guard let color = color else {
            return nil
        }
        var red: CGFloat = 0
        var green: CGFloat = 0
        var blue: CGFloat = 0
        var alpha: CGFloat = 0
        guard UIColor(cgColor: color).getRed(&red, green: &green, blue: &blue, alpha: &alpha) else {
            return nil
        }
        return "#" + hexByte(red) + hexByte(green) + hexByte(blue)
    }

    private static func hexByte(_ component: CGFloat) -> String {
        // Extended-range components can sit outside 0...1; NaN would trap in Int().
        guard component.isFinite else {
            return "00"
        }
        let byte = Int((min(max(component, 0), 1) * 255).rounded())
        let digits = String(byte, radix: 16, uppercase: true)
        return digits.count < 2 ? "0" + digits : digits
    }

    // MARK: - Events

    private static func serialise(
        _ events: [EKEvent],
        store: EKEventStore,
        limits: ReadLimits
    ) -> (records: [[String: Any]], truncated: Bool) {
        let days = deviceDays()

        // `events(matching:)` promises no order, and "first occurrence read" must mean the
        // earliest. An occurrence with no dates cannot be imported and is left out.
        var occurrences: [Occurrence] = []
        for event in events {
            let start: Date? = event.startDate
            let end: Date? = event.endDate
            if let start = start, let end = end {
                occurrences.append(Occurrence(event: event, start: start, end: max(start, end)))
            }
        }
        occurrences.sort { $0.start < $1.start }

        var records: [[String: Any]] = []
        var seriesKeys: [String] = []
        var series: [String: SeriesGroup] = [:]
        var truncated = false

        for occurrence in occurrences {
            let event = occurrence.event
            let rules: [EKRecurrenceRule] = event.recurrenceRules ?? []
            let repeating = !event.isDetached && event.hasRecurrenceRules && !rules.isEmpty

            if repeating {
                let key = seriesKey(event)
                if series[key] != nil {
                    series[key]?.starts.append(occurrence.start)
                    continue
                }
                if records.count + seriesKeys.count >= limits.maxRecords {
                    truncated = true
                    break
                }
                seriesKeys.append(key)
                series[key] = SeriesGroup(template: occurrence, starts: [occurrence.start])
                continue
            }

            if records.count + seriesKeys.count >= limits.maxRecords {
                truncated = true
                break
            }
            records.append(eventRecord(occurrence, limits: limits, days: days))
        }

        for key in seriesKeys {
            if let group = series[key] {
                records.append(seriesRecord(key: key, group: group, store: store, limits: limits, days: days))
            }
        }
        return (records, truncated)
    }

    /// `eventIdentifier` groups the occurrences of one repeating event. It is set on every
    /// event read from the store; the item identifier is only a fallback.
    private static func seriesKey(_ event: EKEvent) -> String {
        let identifier: String? = event.eventIdentifier
        if let identifier = identifier, !identifier.isEmpty {
            return identifier
        }
        return event.calendarItemIdentifier
    }

    /// A one-off event, or a detached occurrence of a series.
    private static func eventRecord(_ occurrence: Occurrence, limits: ReadLimits, days: Calendar) -> [String: Any] {
        let event = occurrence.event
        var record = baseRecord(event, limits: limits)
        record["kind"] = "event"
        record["detached"] = event.isDetached

        if event.isAllDay {
            record["startYmd"] = ymd(occurrence.start, days)
            record["endYmd"] = ymd(exclusiveEndDay(start: occurrence.start, end: occurrence.end, days: days), days)
        } else {
            putTimed(&record, start: occurrence.start, end: occurrence.end, zone: event.timeZone)
        }

        if event.isDetached {
            // For a detached occurrence this is its start BEFORE it was moved.
            let original: Date? = event.occurrenceDate
            if let original = original {
                if event.isAllDay {
                    record["originalStartYmd"] = ymd(original, days)
                } else {
                    record["originalStartMs"] = ms(original)
                }
            }
        }
        return record
    }

    /**
     * One repeating event. Every field comes from the first non-detached occurrence read EXCEPT
     * the start, which is the series' own first occurrence (`event(withIdentifier:)` returns it,
     * and its `occurrenceDate` is its original start even when it was moved). End = start + the
     * template's length, so an edited first occurrence lends the series neither title nor
     * length. When the lookup finds nothing, the earliest occurrence read stands in.
     */
    private static func seriesRecord(
        key: String,
        group: SeriesGroup,
        store: EKEventStore,
        limits: ReadLimits,
        days: Calendar
    ) -> [String: Any] {
        let template = group.template
        let event = template.event
        let first: EKEvent? = store.event(withIdentifier: key)
        let lookedUp: Date? = first?.occurrenceDate
        let start = lookedUp ?? template.start

        var record = baseRecord(event, limits: limits)
        record["kind"] = "series"
        record["seriesKey"] = key
        record["seriesStartGuessed"] = lookedUp == nil

        if event.isAllDay {
            let templateFirstDay = days.startOfDay(for: template.start)
            let templateEndDay = exclusiveEndDay(start: template.start, end: template.end, days: days)
            let span = max(1, days.dateComponents([.day], from: templateFirstDay, to: templateEndDay).day ?? 1)
            let firstDay = days.startOfDay(for: start)
            let endDay = days.date(byAdding: .day, value: span, to: firstDay)
                ?? firstDay.addingTimeInterval(Double(span) * 86_400)
            record["startYmd"] = ymd(firstDay, days)
            record["endYmd"] = ymd(endDay, days)
            record["occurrencesYmd"] = group.starts.map { ymd($0, days) }
        } else {
            let length = template.end.timeIntervalSince(template.start)
            putTimed(&record, start: start, end: start.addingTimeInterval(length), zone: event.timeZone)
            record["occurrencesMs"] = group.starts.map { ms($0) }
        }

        let rules: [EKRecurrenceRule] = event.recurrenceRules ?? []
        record["rules"] = rules.map { ruleRecord($0, allDay: event.isAllDay, days: days) }
        return record
    }

    /// The fields both record kinds share. Text is capped at `maxTextChars`.
    private static func baseRecord(_ event: EKEvent, limits: ReadLimits) -> [String: Any] {
        let owner: EKCalendar? = event.calendar
        let externalId: String? = event.calendarItemExternalIdentifier
        let title: String? = event.title
        let notes: String? = event.notes
        let location: String? = event.location
        var record: [String: Any] = [:]
        record["calendarId"] = owner?.calendarIdentifier ?? ""
        record["externalId"] = externalId ?? ""
        record["title"] = capped(title, limits.maxTextChars)
        record["notes"] = capped(notes, limits.maxTextChars)
        record["location"] = capped(location, limits.maxTextChars)
        record["isAllDay"] = event.isAllDay
        record["status"] = statusWord(event.status)
        return record
    }

    /// Timed values: epoch milliseconds, plus the zone (null when the event floats).
    private static func putTimed(_ record: inout [String: Any], start: Date, end: Date, zone: TimeZone?) {
        record["startMs"] = ms(start)
        record["endMs"] = ms(end)
        if let zone = zone {
            record["tzid"] = zone.identifier
        } else {
            record["tzid"] = NSNull()
        }
    }

    private static func statusWord(_ status: EKEventStatus) -> String {
        switch status {
        case .confirmed:
            return "confirmed"
        case .tentative:
            return "tentative"
        case .canceled:
            return "canceled"
        default:
            return "none"
        }
    }

    // MARK: - Rules

    private static func ruleRecord(_ rule: EKRecurrenceRule, allDay: Bool, days: Calendar) -> [String: Any] {
        let weekdays: [EKRecurrenceDayOfWeek] = rule.daysOfTheWeek ?? []
        var record: [String: Any] = [:]
        record["frequency"] = frequencyWord(rule.frequency)
        record["interval"] = rule.interval
        // EKWeekday numbers Sunday 1 to Saturday 7, as the contract does. Week 0 means every.
        record["daysOfWeek"] = weekdays.map { weekday -> [String: Int] in
            ["day": weekday.dayOfTheWeek.rawValue, "week": weekday.weekNumber]
        }
        record["daysOfMonth"] = integers(rule.daysOfTheMonth)
        record["monthsOfYear"] = integers(rule.monthsOfTheYear)
        record["weeksOfYear"] = integers(rule.weeksOfTheYear)
        record["daysOfYear"] = integers(rule.daysOfTheYear)
        record["setPositions"] = integers(rule.setPositions)

        let end: EKRecurrenceEnd? = rule.recurrenceEnd
        if let end = end {
            let until: Date? = end.endDate
            if let until = until {
                if allDay {
                    record["untilYmd"] = ymd(until, days)
                } else {
                    record["untilMs"] = ms(until)
                }
            } else if end.occurrenceCount > 0 {
                record["count"] = end.occurrenceCount
            }
        }
        return record
    }

    private static func frequencyWord(_ frequency: EKRecurrenceFrequency) -> String {
        switch frequency {
        case .daily:
            return "daily"
        case .weekly:
            return "weekly"
        case .monthly:
            return "monthly"
        case .yearly:
            return "yearly"
        @unknown default:
            // Not in the contract on purpose: the adapter's validation drops the record and
            // counts it as malformed, rather than importing a rule it cannot read.
            return "unknown"
        }
    }

    private static func integers(_ values: [NSNumber]?) -> [Int] {
        return (values ?? []).map { $0.intValue }
    }

    // MARK: - Values

    /// Gregorian day numbering in the device's zone. Not `Calendar.current` itself: on a phone
    /// set to the Buddhist or Japanese calendar that would number the year 2569 or 8.
    private static func deviceDays() -> Calendar {
        var days = Calendar(identifier: .gregorian)
        days.timeZone = TimeZone.current
        return days
    }

    private static func ymd(_ date: Date, _ days: Calendar) -> String {
        let parts = days.dateComponents([.year, .month, .day], from: date)
        return padded(parts.year ?? 0, 4) + "-" + padded(parts.month ?? 0, 2) + "-" + padded(parts.day ?? 0, 2)
    }

    private static func padded(_ value: Int, _ width: Int) -> String {
        let digits = String(value)
        return digits.count >= width ? digits : String(repeating: "0", count: width - digits.count) + digits
    }

    /**
     * The day AFTER an all-day event's last day, as the start of that day (an exclusive end).
     * EventKit ends an all-day event at 23:59:59 of its last day, so this is the day after the
     * day of `end`. An end already sitting exactly on a later midnight is exclusive as it stands.
     */
    private static func exclusiveEndDay(start: Date, end: Date, days: Calendar) -> Date {
        let firstDay = days.startOfDay(for: start)
        let endDay = days.startOfDay(for: end)
        if end == endDay && endDay > firstDay {
            return endDay
        }
        let lastDay = max(endDay, firstDay)
        return days.date(byAdding: .day, value: 1, to: lastDay) ?? lastDay.addingTimeInterval(86_400)
    }

    /// Epoch milliseconds as a JS number.
    private static func ms(_ date: Date) -> Double {
        return (date.timeIntervalSince1970 * 1000).rounded()
    }

    /// At most `limit` UTF-16 units (JS string length), never splitting a character.
    private static func capped(_ text: String?, _ limit: Int) -> String {
        guard let text = text else {
            return ""
        }
        if text.utf16.count <= limit {
            return text
        }
        var kept = ""
        var used = 0
        for character in text {
            let width = String(character).utf16.count
            if used + width > limit {
                break
            }
            kept.append(character)
            used += width
        }
        return kept
    }

    /// A finite JS number option, or nil.
    private static func number(_ call: CAPPluginCall, _ key: String) -> Double? {
        guard let value = call.getValue(key) as? NSNumber else {
            return nil
        }
        let double = value.doubleValue
        return double.isFinite ? double : nil
    }

    /// A non-negative whole number from a finite option, clamped so `Int()` cannot trap.
    private static func whole(_ value: Double) -> Int {
        return Int(min(max(value, 0), 100_000_000))
    }
}
