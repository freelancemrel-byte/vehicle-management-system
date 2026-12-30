export type Role =
  | "Admin"
  | "Driver"
  | "Secretary"
  | "Department Manager"
  | "Maintenance Incharge"
  | "CEO Office";

export interface Organization {
  name: string;
  logoDataUrl: string;
  primaryColor: string;
  licenseNumber: string;
  registrationNumber: string;
  address: string;
  phone: string;
  email: string;
  currency: string;
  tagline: string;
  taxNumber: string;
  website: string;
  city: string;
  country: string;
  invoiceFooter: string;
  bankDetails: string;
}

export interface Department { id: string; name: string; code: string; managerId?: string; }
export interface User { id: string; name: string; email: string; role: Role; departmentId?: string; phone?: string; active: boolean; mustChangePassword?: boolean; }
export interface Driver { id: string; userId?: string; name: string; licenseNumber: string; licenseExpiry: string; phone: string; departmentId: string; }
export interface Garage { id: string; name: string; type: "In-House Workshop" | "External Garage"; address: string; contactPerson: string; phone: string; email?: string; specialties: string; active: boolean; }

export type VehicleStatus = "Available" | "Assigned" | "In Maintenance" | "Out of Service";
export interface Vehicle {
  id: string; plateNumber: string; make: string; model: string; year: number;
  type: string; departmentId: string; driverId?: string; status: VehicleStatus;
  odometer: number; fuelType: string; insuranceExpiry: string; registrationExpiry: string;
  lastServiceDate: string; lastServiceOdometer: number;
  serviceIntervalKm: number; serviceIntervalMonths: number;
}

export type RequestStatus =
  | "Pending Department Manager"
  | "Pending Maintenance Incharge"
  | "Pending CEO Office"
  | "Approved"
  | "Rejected"
  | "In Progress"
  | "Completed"
  | "Cancelled";

export interface ApprovalStep {
  stage: string; actorName: string; role: Role;
  action: "Raised" | "Approved" | "Rejected" | "Garage Selected" | "Completed" | "Started";
  note?: string; at: string;
}

export interface ServiceRequest {
  id: string; requestNumber: string; vehicleId: string; departmentId: string;
  raisedById: string; raisedByName: string; title: string; description: string;
  category: string; priority: "Low" | "Normal" | "High" | "Urgent";
  estimatedCost: number; actualCost?: number; odometer: number;
  garageId?: string; status: RequestStatus; createdAt: string;
  history: ApprovalStep[];
  items?: RequestItem[];
}

export interface Expense {
  id: string; vehicleId: string; departmentId: string; date: string;
  category: "Fuel" | "Maintenance" | "Repair" | "Tyres" | "Insurance" | "Registration" | "Toll" | "Washing" | "Other";
  description: string; amount: number; vendor?: string; garageId?: string;
  odometer?: number; recordedBy: string; serviceRequestId?: string;
}

export interface AppData {
  organization: Organization;
  departments: Department[];
  users: User[];
  drivers: Driver[];
  garages: Garage[];
  vehicles: Vehicle[];
  requests: ServiceRequest[];
  expenses: Expense[];
  products: Product[];
  services: ServiceCatalogItem[];
  requestItems: RequestItem[];
  stockMovements: StockMovement[];
  invoices: Invoice[];
  posSales: PosSale[];
}

export const uid = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36);
export const today = () => new Date().toISOString().slice(0, 10);

export interface Product {
  id: string; sku: string; barcode: string; name: string; category: string; unit: string;
  purchasePrice: number; salePrice: number; stockQty: number; minStock: number;
  supplier?: string; garageId?: string; active: boolean;
}
export interface ServiceCatalogItem {
  id: string; code: string; name: string; category: string;
  price: number; durationMinutes: number; description?: string; active: boolean;
}
export interface RequestItem {
  id: string; requestId: string; itemType: "Product" | "Service";
  refId: string; name: string; qty: number; unitPrice: number; total: number;
}
export interface StockMovement {
  id: string; productId: string; type: "IN" | "OUT" | "ADJUST";
  qty: number; reason: string; refId?: string; createdBy: string; createdAt: string;
}
export interface Invoice {
  id: string; invoiceNumber: string; requestId: string; departmentId: string;
  subtotal: number; discount: number; taxPercent: number; taxAmount: number; total: number;
  status: "Draft" | "Issued" | "Paid" | "Cancelled"; issuedAt: string; createdBy: string;
}

export interface PosSale {
  id: string; saleNumber: string; customerName: string; customerPhone?: string;
  subtotal: number; discount: number; taxPercent: number; taxAmount: number; total: number;
  paymentMethod: "Cash" | "Card" | "Transfer"; amountPaid: number; changeAmount: number;
  soldBy: string; soldById: string; departmentId?: string; createdAt: string;
  status: "Completed" | "Voided"; voidReason?: string; voidedBy?: string;
  items?: PosSaleItem[];
}
export interface PosSaleItem {
  id: string; saleId: string; productId: string; name: string; barcode: string;
  qty: number; unitPrice: number; total: number;
}
