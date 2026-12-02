export type Role = 'ADMIN' | 'ORGANIZER' | 'ATTENDEE';
export type AccountStatus = 'ACTIVE' | 'INACTIVE';
export type EventStatus = 'DRAFT' | 'PUBLISHED' | 'ACTIVE' | 'COMPLETED' | 'CANCELLED';
export type AttendanceStatus = 'PRESENT' | 'REVOKED';
export type VerificationMethod = 'GPS_VERIFIED' | 'MANUAL_OVERRIDE';
export type GeofenceResult = 'INSIDE' | 'OUTSIDE' | 'NOT_CHECKED';
export type RejectionReason =
  | 'INVALID_QR' | 'QR_EXPIRED' | 'QR_REVOKED' | 'QR_EVENT_MISMATCH' | 'EVENT_NOT_ACCEPTING' | 'ATTENDANCE_WINDOW_CLOSED'
  | 'GEOFENCE_NOT_CONFIGURED' | 'INVALID_LOCATION' | 'LOW_GPS_ACCURACY' | 'STALE_LOCATION' | 'MOCK_LOCATION_DETECTED'
  | 'OUTSIDE_GEOFENCE' | 'DUPLICATE_ATTENDANCE';

export interface PageMeta {
  page: number;
  pageSize: number;
  total: number;
  totalPages: number;
}
export interface Paged<T> {
  data: T[];
  meta: PageMeta;
}

export interface User {
  id: string;
  fullName: string;
  email: string;
  studentNumber: string | null;
  role: Role;
  status: AccountStatus;
  lastLoginAt: string | null;
  createdAt: string;
}

export interface Session {
  user: User;
  accessToken: string;
  accessTokenExpiresIn: number;
}

export interface GeoJsonPolygon {
  type: 'Polygon';
  coordinates: [number, number][][];
}

export interface Geofence {
  id: string;
  eventId: string;
  boundary: GeoJsonPolygon;
  gpsAccuracyLimit: number;
  areaSquareMeters: number;
  updatedAt: string;
}

export interface EventItem {
  id: string;
  title: string;
  description: string;
  category: string;
  startTime: string;
  endTime: string;
  attendanceStart: string;
  attendanceEnd: string;
  venueName: string;
  venueAddress: string;
  posterUrl: string | null;
  expectedAttendees: number | null;
  qrTtlSeconds: number;
  organizerId: string;
  organizer: { id: string; fullName: string; email: string };
  status: EventStatus;
  storedStatus: EventStatus;
  acceptingAttendance: boolean;
  hasGeofence: boolean;
  geofence: { id: string; gpsAccuracyLimit: number; areaSquareMeters: number; updatedAt: string } | null;
  attendanceCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface AttendanceRecord {
  id: string;
  eventId: string;
  attendeeId: string;
  checkInTime: string;
  attendanceDate: string;
  verificationMethod: VerificationMethod;
  status: AttendanceStatus;
  qrTokenId: string | null;
  latitude: number | null;
  longitude: number | null;
  gpsAccuracy: number | null;
  locationTimestamp: string | null;
  geofenceResult: GeofenceResult;
  mockLocation: boolean;
  source: 'MOBILE_APP' | 'WEB_MANUAL';
  overrideReason: string | null;
  overriddenAt: string | null;
  createdAt: string;
  event: { id: string; title: string; venueName: string; startTime: string; endTime: string; status: EventStatus; venueAddress?: string; attendanceStart?: string; attendanceEnd?: string; geofence?: { boundary: GeoJsonPolygon; gpsAccuracyLimit: number } | null };
  attendee: { id: string; fullName: string; email: string; studentNumber: string | null };
  overriddenBy: { id: string; fullName: string } | null;
  qrToken?: { id: string; createdAt: string; expiresAt: string } | null;
  attempts?: AttemptSummary[];
}

export interface AttemptSummary {
  id: string;
  attemptedAt: string;
  result: 'ACCEPTED' | 'REJECTED';
  rejectionReason: RejectionReason | null;
  gpsAccuracy: number | null;
  geofenceResult: GeofenceResult;
  mockLocation: boolean;
  responseTimeMs: number | null;
}

export interface AttendanceAttempt extends AttemptSummary {
  eventId: string | null;
  attendeeId: string;
  event: { id: string; title: string } | null;
  attendee: { id: string; fullName: string; email: string; studentNumber: string | null };
}

export interface AttendanceSummary {
  totals: {
    events: number;
    acceptedAttendance: number;
    gpsVerified: number;
    manualOverride: number;
    revoked: number;
    uniqueAttendees: number;
    acceptedAttempts: number;
    rejectedAttempts: number;
    duplicateAttempts: number;
    totalAttempts: number;
    registeredAttendees: number;
    expectedAttendees: number | null;
    attendancePercentage: number | null;
    acceptanceRate: number | null;
  };
  rejectionReasons: { reason: RejectionReason; count: number }[];
  byEvent: {
    eventId: string;
    title: string;
    venueName: string;
    startTime: string;
    status: EventStatus;
    expectedAttendees: number | null;
    accepted: number;
    gpsVerified: number;
    manualOverride: number;
    revoked: number;
    rejectedAttempts: number;
    duplicateAttempts: number;
    attendancePercentage: number | null;
  }[];
  byDate: { date: string; accepted: number; rejected: number }[];
}

export interface AuditLog {
  id: string;
  action: string;
  entityType: string;
  entityId: string | null;
  description: string;
  createdAt: string;
  user: { id: string; fullName: string; email: string; role: Role } | null;
}

export interface QrIssued {
  id: string;
  eventId: string;
  qrData: string;
  issuedAt: string;
  expiresAt: string;
  ttlSeconds: number;
  serverTime: string;
  attendanceEnd: string;
}

export interface QrStatus {
  active: boolean;
  token: { id: string; issuedAt: string; expiresAt: string } | null;
  acceptingAttendance: boolean;
  eventStatus: EventStatus;
  attendanceStart: string;
  attendanceEnd: string;
  ttlSeconds: number;
  serverTime: string;
}

export interface Settings {
  defaultQrTtlSeconds: number;
  defaultGpsAccuracyLimit: number;
  maxLocationAgeSeconds: number;
  maxClockSkewSeconds: number;
  rejectMockLocations: boolean;
  attendanceRetentionDays: number;
  updatedAt: string;
}
