import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { useAuth } from './AuthContext';
import { api } from '../lib/api';
import { useRealtime } from '../lib/realtime';
import type {
  AdvertisingDocPhoto,
  AdvertisingDocPin,
  AdvertisingItem,
  AdvertisingOrder,
  AdvertisingPrintingOrder,
  AdvertisingSchedule,
  AdvertisingStaff,
  AdvertisingStatus,
  AdvertisingTask,
  AdvertisingTaskStatus,
} from '../lib/types';

export interface AddAdvertisingOrderInput
  extends Omit<
    AdvertisingOrder,
    'id' | 'spk_number' | 'revision_logs' | 'photos' | 'pins' | 'created_at' | 'updated_at' | 'is_revisual'
  > {
  spk_number?: string;
  is_revisual?: boolean;
  photos?: AdvertisingDocPhoto[];
  pins?: AdvertisingDocPin[];
}

export interface AddAdvertisingTaskInput
  extends Omit<AdvertisingTask, 'id' | 'code' | 'created_at' | 'updated_at'> {
  code?: string;
}

export interface UpdateSurveyPayload {
  location_address?: string;
  maps_url?: string;
  pic_name?: string;
  pic_phone?: string;
  survey_notes?: string;
}

interface AdvertisingStatePayload {
  orders: AdvertisingOrder[];
  tasks: AdvertisingTask[];
  staff: AdvertisingStaff[];
  printingOrders: AdvertisingPrintingOrder[];
}

interface AdvertisingContextValue {
  orders: AdvertisingOrder[];
  tasks: AdvertisingTask[];
  staff: AdvertisingStaff[];
  printingOrders: AdvertisingPrintingOrder[];
  loading: boolean;
  error: string;
  refresh: () => Promise<void>;
  getOrder: (id: string) => AdvertisingOrder | undefined;
  getTask: (id: string) => AdvertisingTask | undefined;
  addOrder: (input: AddAdvertisingOrderInput) => Promise<AdvertisingOrder>;
  addTask: (input: AddAdvertisingTaskInput) => Promise<AdvertisingTask>;
  updateTask: (id: string, patch: Partial<AdvertisingTask>) => Promise<AdvertisingTask>;
  updateTaskStatus: (id: string, status: AdvertisingTaskStatus, linkedPrintingOrderId?: number) => Promise<AdvertisingTask>;
  deleteTask: (id: string) => Promise<void>;
  updateStatus: (id: string, status: AdvertisingStatus) => Promise<AdvertisingOrder>;
  updateSchedule: (id: string, schedule: Partial<AdvertisingSchedule>) => Promise<AdvertisingOrder>;
  updateSurvey: (id: string, payload: UpdateSurveyPayload) => Promise<AdvertisingOrder>;
  updateItemSize: (
    orderId: string,
    itemId: string,
    newWidthM: number,
    newHeightM: number,
    reason: string,
    updatedBy?: string,
  ) => Promise<AdvertisingOrder>;
  addItem: (orderId: string, item: Omit<AdvertisingItem, 'id'>) => Promise<AdvertisingOrder>;
  removeItem: (orderId: string, itemId: string) => Promise<AdvertisingOrder>;
  addPhoto: (
    orderId: string,
    photo: Omit<AdvertisingDocPhoto, 'id' | 'created_at'> | Array<Omit<AdvertisingDocPhoto, 'id' | 'created_at'>>,
  ) => Promise<AdvertisingOrder>;
  removePhoto: (orderId: string, photoId: string) => Promise<AdvertisingOrder>;
  addPin: (orderId: string, pin: Omit<AdvertisingDocPin, 'id' | 'created_at'>) => Promise<AdvertisingDocPin>;
  completeOrder: (orderId: string, note?: string) => Promise<AdvertisingOrder>;
  resetDemo: () => Promise<void>;
}

const AdvertisingContext = createContext<AdvertisingContextValue | null>(null);

const ALLOWED_ROLES = new Set(['super_admin', 'owner', 'admin', 'advertising']);

export function AdvertisingProvider({ children }: { children: React.ReactNode }) {
  const { user } = useAuth();
  const [state, setState] = useState<AdvertisingStatePayload>({
    orders: [],
    tasks: [],
    staff: [],
    printingOrders: [],
  });
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const canAccess = Boolean(user && ALLOWED_ROLES.has(user.role));

  const refresh = useCallback(async () => {
    if (!canAccess) {
      setState({ orders: [], tasks: [], staff: [], printingOrders: [] });
      return;
    }
    setLoading(true);
    try {
      const data = await api<AdvertisingStatePayload>('/api/advertising/state');
      setState({
        orders: Array.isArray(data.orders) ? data.orders : [],
        tasks: Array.isArray(data.tasks) ? data.tasks : [],
        staff: Array.isArray(data.staff) ? data.staff : [],
        printingOrders: Array.isArray(data.printingOrders) ? data.printingOrders : [],
      });
      setError('');
    } catch (err) {
      setError((err as Error).message || 'Gagal memuat data advertising.');
    } finally {
      setLoading(false);
    }
  }, [canAccess]);

  useEffect(() => {
    void refresh();
  }, [refresh, user?.id, user?.role]);

  useRealtime((event) => {
    if (!canAccess) return;
    if (event.type === 'advertising:changed') {
      void refresh();
    }
  }, [canAccess, refresh]);

  const upsertOrder = useCallback((order: AdvertisingOrder) => {
    setState((prev) => {
      const exists = prev.orders.some((o) => o.id === order.id);
      return {
        ...prev,
        orders: exists
          ? prev.orders.map((o) => (o.id === order.id ? order : o))
          : [order, ...prev.orders],
      };
    });
  }, []);

  const upsertTask = useCallback((task: AdvertisingTask) => {
    setState((prev) => {
      const exists = prev.tasks.some((t) => t.id === task.id);
      return {
        ...prev,
        tasks: exists
          ? prev.tasks.map((t) => (t.id === task.id ? task : t))
          : [task, ...prev.tasks],
      };
    });
  }, []);

  const getOrder = useCallback(
    (id: string) => state.orders.find((o) => o.id === id || o.spk_number === id),
    [state.orders],
  );

  const getTask = useCallback(
    (id: string) => state.tasks.find((t) => t.id === id || t.code === id),
    [state.tasks],
  );

  const addOrder = useCallback(async (input: AddAdvertisingOrderInput): Promise<AdvertisingOrder> => {
    const res = await api<{ order: AdvertisingOrder }>('/api/advertising/orders', {
      method: 'POST',
      body: JSON.stringify(input),
    });
    upsertOrder(res.order);
    if (input.survey_task_id) {
      void refresh();
    }
    return res.order;
  }, [refresh, upsertOrder]);

  const addTask = useCallback(async (input: AddAdvertisingTaskInput): Promise<AdvertisingTask> => {
    const res = await api<{ task: AdvertisingTask }>('/api/advertising/tasks', {
      method: 'POST',
      body: JSON.stringify(input),
    });
    upsertTask(res.task);
    return res.task;
  }, [upsertTask]);

  const updateTask = useCallback(async (id: string, patch: Partial<AdvertisingTask>): Promise<AdvertisingTask> => {
    const res = await api<{ task: AdvertisingTask }>(`/api/advertising/tasks/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify(patch),
    });
    upsertTask(res.task);
    return res.task;
  }, [upsertTask]);

  const updateTaskStatus = useCallback(
    async (id: string, status: AdvertisingTaskStatus, linkedPrintingOrderId?: number): Promise<AdvertisingTask> => {
      const res = await api<{ task: AdvertisingTask }>(`/api/advertising/tasks/${encodeURIComponent(id)}/status`, {
        method: 'PATCH',
        body: JSON.stringify({
          status,
          ...(linkedPrintingOrderId ? { linked_printing_order_id: linkedPrintingOrderId } : {}),
        }),
      });
      upsertTask(res.task);
      return res.task;
    },
    [upsertTask],
  );

  const deleteTask = useCallback(async (id: string): Promise<void> => {
    await api<{ ok: boolean }>(`/api/advertising/tasks/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    });
    setState((prev) => ({
      ...prev,
      tasks: prev.tasks.filter((t) => t.id !== id),
    }));
  }, []);

  const updateStatus = useCallback(async (id: string, status: AdvertisingStatus): Promise<AdvertisingOrder> => {
    const res = await api<{ order: AdvertisingOrder }>(`/api/advertising/orders/${encodeURIComponent(id)}/status`, {
      method: 'PATCH',
      body: JSON.stringify({ status }),
    });
    upsertOrder(res.order);
    return res.order;
  }, [upsertOrder]);

  const updateSchedule = useCallback(async (id: string, schedule: Partial<AdvertisingSchedule>): Promise<AdvertisingOrder> => {
    const res = await api<{ order: AdvertisingOrder }>(`/api/advertising/orders/${encodeURIComponent(id)}/schedule`, {
      method: 'PATCH',
      body: JSON.stringify(schedule),
    });
    upsertOrder(res.order);
    return res.order;
  }, [upsertOrder]);

  const updateSurvey = useCallback(async (id: string, payload: UpdateSurveyPayload): Promise<AdvertisingOrder> => {
    const res = await api<{ order: AdvertisingOrder }>(`/api/advertising/orders/${encodeURIComponent(id)}/survey`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    });
    upsertOrder(res.order);
    return res.order;
  }, [upsertOrder]);

  const updateItemSize = useCallback(
    async (
      orderId: string,
      itemId: string,
      newWidthM: number,
      newHeightM: number,
      reason: string,
      updatedBy?: string,
    ): Promise<AdvertisingOrder> => {
      const res = await api<{ order: AdvertisingOrder }>(`/api/advertising/orders/${encodeURIComponent(orderId)}/revisions`, {
        method: 'POST',
        body: JSON.stringify({ itemId, newWidthM, newHeightM, reason, updatedBy }),
      });
      upsertOrder(res.order);
      return res.order;
    },
    [upsertOrder],
  );

  const addItem = useCallback(async (orderId: string, item: Omit<AdvertisingItem, 'id'>): Promise<AdvertisingOrder> => {
    const res = await api<{ order: AdvertisingOrder }>(`/api/advertising/orders/${encodeURIComponent(orderId)}/items`, {
      method: 'POST',
      body: JSON.stringify(item),
    });
    upsertOrder(res.order);
    return res.order;
  }, [upsertOrder]);

  const removeItem = useCallback(async (orderId: string, itemId: string): Promise<AdvertisingOrder> => {
    const res = await api<{ order: AdvertisingOrder }>(
      `/api/advertising/orders/${encodeURIComponent(orderId)}/items/${encodeURIComponent(itemId)}`,
      { method: 'DELETE' },
    );
    upsertOrder(res.order);
    return res.order;
  }, [upsertOrder]);

  const addPhoto = useCallback(
    async (
      orderId: string,
      photo: Omit<AdvertisingDocPhoto, 'id' | 'created_at'> | Array<Omit<AdvertisingDocPhoto, 'id' | 'created_at'>>,
    ): Promise<AdvertisingOrder> => {
      const photos = Array.isArray(photo) ? photo : [photo];
      const res = await api<{ order: AdvertisingOrder }>(`/api/advertising/orders/${encodeURIComponent(orderId)}/photos`, {
        method: 'POST',
        body: JSON.stringify({ photos }),
      });
      upsertOrder(res.order);
      return res.order;
    },
    [upsertOrder],
  );

  const removePhoto = useCallback(async (orderId: string, photoId: string): Promise<AdvertisingOrder> => {
    const res = await api<{ order: AdvertisingOrder }>(
      `/api/advertising/orders/${encodeURIComponent(orderId)}/photos/${encodeURIComponent(photoId)}`,
      { method: 'DELETE' },
    );
    upsertOrder(res.order);
    return res.order;
  }, [upsertOrder]);

  const addPin = useCallback(
    async (orderId: string, pin: Omit<AdvertisingDocPin, 'id' | 'created_at'>): Promise<AdvertisingDocPin> => {
      const res = await api<{ order: AdvertisingOrder; pin: AdvertisingDocPin }>(
        `/api/advertising/orders/${encodeURIComponent(orderId)}/pins`,
        {
          method: 'POST',
          body: JSON.stringify(pin),
        },
      );
      upsertOrder(res.order);
      return res.pin;
    },
    [upsertOrder],
  );

  const completeOrder = useCallback(async (orderId: string, note?: string): Promise<AdvertisingOrder> => {
    const res = await api<{ order: AdvertisingOrder }>(`/api/advertising/orders/${encodeURIComponent(orderId)}/complete`, {
      method: 'POST',
      body: JSON.stringify({ note }),
    });
    upsertOrder(res.order);
    return res.order;
  }, [upsertOrder]);

  const resetDemo = useCallback(async (): Promise<void> => {
    await api<{ ok: boolean }>('/api/advertising/reset-demo', { method: 'POST' });
    await refresh();
  }, [refresh]);

  return (
    <AdvertisingContext.Provider
      value={{
        orders: state.orders,
        tasks: state.tasks,
        staff: state.staff,
        printingOrders: state.printingOrders,
        loading,
    error,
        refresh,
        getOrder,
        getTask,
        addOrder,
        addTask,
        updateTask,
        updateTaskStatus,
        deleteTask,
        updateStatus,
        updateSchedule,
        updateSurvey,
        updateItemSize,
        addItem,
        removeItem,
        addPhoto,
        removePhoto,
        addPin,
        completeOrder,
        resetDemo,
      }}
    >
      {children}
    </AdvertisingContext.Provider>
  );
}

export function useAdvertising() {
  const ctx = useContext(AdvertisingContext);
  if (!ctx) throw new Error('useAdvertising harus digunakan di dalam AdvertisingProvider');
  return ctx;
}
