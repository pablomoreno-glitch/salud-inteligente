import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api, ApiError, getCustomerToken, setCustomerToken } from "./api";
import type { CustomerAccount, TrackedOrder } from "../types";

export const customerQueryKey = ["customer"] as const;

interface Session {
  token: string;
  customer: CustomerAccount;
}

export interface RegisterInput {
  name: string;
  email: string;
  phone: string;
  password: string;
  consent: boolean;
}

/** The signed-in customer, or null for a guest. */
export function useCustomer() {
  return useQuery({
    queryKey: customerQueryKey,
    queryFn: async () => {
      if (!getCustomerToken()) return null;
      try {
        return await api.get<CustomerAccount>("/v1/customers/me");
      } catch (error) {
        if (error instanceof ApiError && error.status === 401) {
          setCustomerToken(null);
          return null;
        }
        throw error;
      }
    },
  });
}

function useStartSession<T>(path: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: T) => api.post<Session>(path, input),
    onSuccess: (session) => {
      setCustomerToken(session.token);
      queryClient.setQueryData(customerQueryKey, session.customer);
    },
  });
}

export const useRegister = () => useStartSession<RegisterInput>("/v1/customers/register");

export const useLogin = () =>
  useStartSession<{ identifier: string; password: string }>("/v1/customers/login");

export function useLogout() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async () => {
      // Signing out here must work even if the server cannot be reached.
      await api.post("/v1/customers/logout").catch(() => undefined);
    },
    onSettled: () => {
      setCustomerToken(null);
      queryClient.setQueryData(customerQueryKey, null);
      queryClient.removeQueries({ queryKey: ["customer-orders"] });
    },
  });
}

export function useResendCoupon() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => api.post<CustomerAccount>("/v1/customers/coupon"),
    onSuccess: (customer) => queryClient.setQueryData(customerQueryKey, customer),
  });
}

export function useMyOrders() {
  return useQuery({
    queryKey: ["customer-orders"],
    queryFn: async () => (await api.get<{ items: TrackedOrder[] }>("/v1/customers/orders")).items,
    staleTime: 0,
  });
}
