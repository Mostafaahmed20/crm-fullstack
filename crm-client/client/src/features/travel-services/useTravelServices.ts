import { useCallback, useEffect, useMemo, useState } from "react";
import { toast } from "sonner";

import { requestJson } from "@/shared/api/http";
import { TravelService, TravelServiceInput, travelServiceApi } from "./api";

type CustomerOption = { _id: string; agencyName: string; customerName?: string };

/**
 * State for one request's travel services: the list, the running totals, and the
 * three mutations. Keeps the panel a view instead of a place where data is fetched.
 */
export function useTravelServices(boardId: string, requestId: string) {
  const [services, setServices] = useState<TravelService[]>([]);
  const [customers, setCustomers] = useState<CustomerOption[]>([]);
  const [isSaving, setIsSaving] = useState(false);

  const load = useCallback(() => {
    travelServiceApi
      .list(boardId, requestId)
      .then(setServices)
      .catch(() => toast.error("Could not load travel services"));
  }, [boardId, requestId]);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    requestJson<CustomerOption[]>("/api/customers", {}, "Could not load customers")
      .then((data) => setCustomers(Array.isArray(data) ? data : []))
      .catch(() => setCustomers([]));
  }, []);

  const totals = useMemo(
    () =>
      services.reduce(
        (sum, service) => ({ net: sum.net + service.netCost, sale: sum.sale + service.sellingPrice }),
        { net: 0, sale: 0 }
      ),
    [services]
  );

  const addService = useCallback(
    async (input: TravelServiceInput) => {
      setIsSaving(true);
      try {
        const service = await travelServiceApi.create(boardId, requestId, input);
        setServices((current) => [...current, service]);
        // The draft quote is built from these services, so it has to know they moved.
        window.dispatchEvent(new Event("travel-services-changed"));
        toast.success("Travel service added");
        return service;
      } catch (error) {
        toast.error(error instanceof Error ? error.message : "Could not add service");
        return null;
      } finally {
        setIsSaving(false);
      }
    },
    [boardId, requestId]
  );

  const removeService = useCallback(
    async (serviceId: string) => {
      try {
        await travelServiceApi.remove(boardId, requestId, serviceId);
        setServices((current) => current.filter((service) => service._id !== serviceId));
        window.dispatchEvent(new Event("travel-services-changed"));
      } catch (error) {
        toast.error(error instanceof Error ? error.message : "Could not remove service");
      }
    },
    [boardId, requestId]
  );

  return { services, customers, totals, profit: totals.sale - totals.net, isSaving, addService, removeService, reload: load };
}
