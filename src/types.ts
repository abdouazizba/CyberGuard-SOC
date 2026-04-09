import { Timestamp } from 'firebase/firestore';

export type Severity = 'low' | 'medium' | 'high' | 'critical';
export type IncidentStatus = 'open' | 'in-progress' | 'resolved' | 'closed';
export type UserRole = 'admin' | 'analyst' | 'reporter';

export interface Incident {
  id: string;
  ticketCode: string; // New field
  title: string;
  description: string;
  severity: Severity;
  status: IncidentStatus;
  source: string; // New field
  destination: string; // New field
  packetInfo?: string; // New field
  reporterId: string;
  reporterName: string;
  analystId?: string;
  analystName?: string;
  createdAt: Timestamp;
  updatedAt: Timestamp;
}

export interface UserProfile {
  uid: string;
  name: string;
  email: string;
  role: UserRole;
}
