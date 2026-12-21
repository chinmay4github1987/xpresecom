import type { components } from "./schema";
import { request } from "./client";

export type Order = components["schemas"]["Order"];
export type OrderSummary = components["schemas"]["OrderSummary"];
export type OrderStatus = Order["status"];
export type PlaceOrder = components["schemas"]["PlaceOrder"];
export type Address = components["schemas"]["Address"];
export type PaymentOptions = components["schemas"]["PaymentOptions"];
export type ConfirmPayment = components["schemas"]["ConfirmPayment"];

type F = typeof fetch;

export const getPaymentOptions = (token: string, f: F = fetch) => request<PaymentOptions>("GET", "/orders/payment-options", { accessToken: token, fetchImpl: f });
export const placeOrder = (token: string, order: PlaceOrder, f: F = fetch) => request<Order>("POST", "/orders", { body: order, accessToken: token, fetchImpl: f });
export const listMyOrders = (token: string, f: F = fetch) => request<OrderSummary[]>("GET", "/orders", { accessToken: token, fetchImpl: f });
export const getMyOrder = (token: string, id: string, f: F = fetch) => request<Order>("GET", `/orders/${id}`, { accessToken: token, fetchImpl: f });
export const confirmPayment = (token: string, id: string, payment: ConfirmPayment, f: F = fetch) =>
  request<Order>("POST", `/orders/${id}/payment`, { body: payment, accessToken: token, fetchImpl: f });
export const cancelOrder = (token: string, id: string, f: F = fetch) => request<Order>("POST", `/orders/${id}/cancel`, { accessToken: token, fetchImpl: f });

// Operations (ADMIN)
export const listOpenOrders = (token: string, f: F = fetch) => request<Order[]>("GET", "/admin/orders", { accessToken: token, fetchImpl: f });
export const advanceOrder = (token: string, id: string, status: "PACKED" | "SHIPPED" | "OUT_FOR_DELIVERY", f: F = fetch) =>
  request<Order>("POST", `/admin/orders/${id}/status`, { body: { status }, accessToken: token, fetchImpl: f });
export const deliverOrder = (token: string, id: string, otp: string, f: F = fetch) =>
  request<Order>("POST", `/admin/orders/${id}/deliver`, { body: { otp }, accessToken: token, fetchImpl: f });
export const resetDeliveryOtp = (token: string, id: string, f: F = fetch) =>
  request<Order>("POST", `/admin/orders/${id}/delivery-otp`, { accessToken: token, fetchImpl: f });

export const STATUS_LABEL: Record<OrderStatus, string> = {
  PENDING_PAYMENT: "Awaiting payment",
  CONFIRMED: "Confirmed",
  PACKED: "Packed",
  SHIPPED: "Shipped",
  OUT_FOR_DELIVERY: "Out for delivery",
  DELIVERED: "Delivered",
  CANCELLED: "Cancelled",
};

export const PAYMENT_LABEL: Record<Order["paymentStatus"], string> = {
  PENDING: "Not paid yet",
  PAID: "Paid",
  REFUND_PENDING: "Refund pending",
  VOID: "Not charged",
};

/** The delivery journey shown as a tracker, in order. */
export const JOURNEY: OrderStatus[] = ["CONFIRMED", "PACKED", "SHIPPED", "OUT_FOR_DELIVERY", "DELIVERED"];
