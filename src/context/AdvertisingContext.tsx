import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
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
import {
  ADV_STAFF,
  MOCK_ADV_ORDERS,
  MOCK_ADV_TASKS,
  MOCK_PRINTING_ORDERS,
} from '../lib/mockAdvertisingData';

const STORAGE_KEY = 'reffo_advertising_state_v1';

interface StoredState {
  orders: AdvertisingOrder[];
  tasks: AdvertisingTask[];
}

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

interface AdvertisingContextValue {
  orders: AdvertisingOrder[];
  tasks: AdvertisingTask[];
  staff: AdvertisingStaff[];
  printingOrders: AdvertisingPrintingOrder[];
  getOrder: (id: string) => AdvertisingOrder | undefined;
  getTask: (id: string) => AdvertisingTask | undefined;
  addOrder: (input: AddAdvertisingOrderInput) => AdvertisingOrder;
  addTask: (input: AddAdvertisingTaskInput) => AdvertisingTask;
  updateTask: (id: string, patch: Partial<AdvertisingTask>) => void;
  updateTaskStatus: (id: string, status: AdvertisingTaskStatus) => void;
  deleteTask: (id: string) => void;
  updateStatus: (id: string, status: AdvertisingStatus) => void;
  updateSchedule: (id: string, schedule: Partial<AdvertisingSchedule>) => void;
  updateSurvey: (id: string, payload: UpdateSurveyPayload) => void;
  updateItemSize: (
    orderId: string,
    itemId: string,
    newWidthM: number,
    newHeightM: number,
    reason: string,
    updatedBy?: string,
  ) => void;
  addItem: (orderId: string, item: Omit<AdvertisingItem, 'id'>) => void;
  removeItem: (orderId: string, itemId: string) => void;
  addPhoto: (
    orderId: string,
    photo: Omit<AdvertisingDocPhoto, 'id' | 'created_at'> | Array<Omit<AdvertisingDocPhoto, 'id' | 'created_at'>>,
  ) => void;
  removePhoto: (orderId: string, photoId: string) => void;
  addPin: (orderId: string, pin: Omit<AdvertisingDocPin, 'id' | 'created_at'>) => AdvertisingDocPin;
  completeOrder: (orderId: string, note?: string) => void;
  resetDemo: () => void;
}

const AdvertisingContext = createContext<AdvertisingContextValue | null>(null);

const nowTimestamp = () => {
  const d = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
};

const uid = (prefix: string) => `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;

function loadInitial(): StoredState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<StoredState>;
      if (Array.isArray(parsed.orders) && Array.isArray(parsed.tasks)) {
        return { orders: parsed.orders, tasks: parsed.tasks };
      }
    }
  } catch {
    // ignore storage errors
  }
  return {
    orders: structuredClone(MOCK_ADV_ORDERS),
    tasks: structuredClone(MOCK_ADV_TASKS),
  };
}

export function AdvertisingProvider({ children }: { children: React.ReactNode }) {
  const [state, setState] = useState<StoredState>(loadInitial);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch {
      // ignore quota exceeded
    }
  }, [state]);

  const getOrder = useCallback(
    (id: string) => state.orders.find((o) => o.id === id || o.spk_number === id),
    [state.orders],
  );

  const getTask = useCallback(
    (id: string) => state.tasks.find((t) => t.id === id || t.code === id),
    [state.tasks],
  );

  const addOrder = useCallback((input: AddAdvertisingOrderInput): AdvertisingOrder => {
    const ts = nowTimestamp();
    const id = uid('adv');
    let createdOrder!: AdvertisingOrder;

    setState((prev) => {
      const seqNum = prev.orders.length + 1;
      const spkNumber = input.spk_number || `SPK-ADV-${String(seqNum).padStart(3, '0')}`;
      const sjNumber = input.schedule?.sj_number || `SJ-ADV-202612-${String(seqNum).padStart(3, '0')}`;
      const isRevisual =
        typeof input.is_revisual === 'boolean'
          ? input.is_revisual
          : input.source === 'printing' && !input.frame_production;

      createdOrder = {
        ...input,
        id,
        spk_number: spkNumber,
        is_revisual: isRevisual,
        schedule: {
          ...input.schedule,
          team_ids: input.schedule?.team_ids || [],
          sj_number: sjNumber,
        },
        revision_logs: [],
        photos: input.photos || [],
        pins: input.pins || [],
        created_at: ts,
        updated_at: ts,
      };

      const nextTasks = input.survey_task_id
        ? prev.tasks.map((t) =>
            t.id === input.survey_task_id
              ? { ...t, status: 'converted_to_order' as AdvertisingTaskStatus, linked_adv_id: id, updated_at: ts }
              : t,
          )
        : prev.tasks;

      return {
        orders: [createdOrder, ...prev.orders],
        tasks: nextTasks,
      };
    });

    return createdOrder;
  }, []);

  const addTask = useCallback((input: AddAdvertisingTaskInput): AdvertisingTask => {
    const ts = nowTimestamp();
    const id = uid('task');
    let createdTask!: AdvertisingTask;

    setState((prev) => {
      const seq = String(prev.tasks.length + 1).padStart(3, '0');
      const prefix = input.type === 'survei' ? 'SRV' : 'TSK';
      const code = input.code || `${prefix}-202612-${seq}`;
      createdTask = {
        ...input,
        id,
        code,
        measured_items: input.measured_items || [],
        photos: input.photos || [],
        sketches: input.sketches || [],
        created_at: ts,
        updated_at: ts,
      };
      return {
        ...prev,
        tasks: [createdTask, ...prev.tasks],
      };
    });

    return createdTask;
  }, []);

  const updateTask = useCallback((id: string, patch: Partial<AdvertisingTask>) => {
    const ts = nowTimestamp();
    setState((prev) => ({
      ...prev,
      tasks: prev.tasks.map((t) => (t.id === id ? { ...t, ...patch, updated_at: ts } : t)),
    }));
  }, []);

  const updateTaskStatus = useCallback((id: string, status: AdvertisingTaskStatus) => {
    const ts = nowTimestamp();
    setState((prev) => ({
      ...prev,
      tasks: prev.tasks.map((t) => (t.id === id ? { ...t, status, updated_at: ts } : t)),
    }));
  }, []);

  const deleteTask = useCallback((id: string) => {
    setState((prev) => ({
      ...prev,
      tasks: prev.tasks.filter((t) => t.id !== id),
    }));
  }, []);

  const updateStatus = useCallback((id: string, status: AdvertisingStatus) => {
    const ts = nowTimestamp();
    setState((prev) => ({
      ...prev,
      orders: prev.orders.map((o) =>
        o.id === id
          ? {
              ...o,
              status,
              completed_at: status === 'selesai' ? o.completed_at || ts : o.completed_at,
              updated_at: ts,
            }
          : o,
      ),
    }));
  }, []);

  const updateSchedule = useCallback((id: string, schedule: Partial<AdvertisingSchedule>) => {
    const ts = nowTimestamp();
    setState((prev) => ({
      ...prev,
      orders: prev.orders.map((o) => {
        if (o.id !== id) return o;
        const nextSchedule: AdvertisingSchedule = { ...o.schedule, ...schedule };
        const shouldMoveToTerjadwal =
          Boolean(nextSchedule.install_date) &&
          ['siap_pasang', 'produksi_rangka', 'survei', 'revisual_antrean'].includes(o.status);
        return {
          ...o,
          schedule: nextSchedule,
          status: shouldMoveToTerjadwal ? 'terjadwal' : o.status,
          updated_at: ts,
        };
      }),
    }));
  }, []);

  const updateSurvey = useCallback((id: string, payload: UpdateSurveyPayload) => {
    const ts = nowTimestamp();
    setState((prev) => ({
      ...prev,
      orders: prev.orders.map((o) => (o.id === id ? { ...o, ...payload, updated_at: ts } : o)),
    }));
  }, []);

  const updateItemSize = useCallback(
    (
      orderId: string,
      itemId: string,
      newWidthM: number,
      newHeightM: number,
      reason: string,
      updatedBy = 'Tim Lapangan',
    ) => {
      const ts = nowTimestamp();
      setState((prev) => ({
        ...prev,
        orders: prev.orders.map((o) => {
          if (o.id !== orderId) return o;
          const target = o.items.find((it) => it.id === itemId);
          if (!target) return o;

          const logEntry = {
            id: uid('rev'),
            item_id: itemId,
            item_name: target.name,
            old_width_m: Number(target.width_m),
            old_height_m: Number(target.height_m),
            new_width_m: Number(newWidthM),
            new_height_m: Number(newHeightM),
            reason: reason.trim() || 'Penyesuaian ukuran hasil cek lapangan',
            updated_by: updatedBy,
            created_at: ts,
          };

          const nextItems = o.items.map((it) =>
            it.id === itemId
              ? {
                  ...it,
                  original_width_m: it.original_width_m ?? it.width_m,
                  original_height_m: it.original_height_m ?? it.height_m,
                  width_m: Number(newWidthM),
                  height_m: Number(newHeightM),
                  saved_for_repeat: true,
                }
              : it,
          );

          return {
            ...o,
            items: nextItems,
            repeat_saved: true,
            revision_logs: [...o.revision_logs, logEntry],
            updated_at: ts,
          };
        }),
      }));
    },
    [],
  );

  const addItem = useCallback((orderId: string, item: Omit<AdvertisingItem, 'id'>) => {
    const ts = nowTimestamp();
    const newItem: AdvertisingItem = { ...item, id: uid('item') };
    setState((prev) => ({
      ...prev,
      orders: prev.orders.map((o) =>
        o.id === orderId ? { ...o, items: [...o.items, newItem], updated_at: ts } : o,
      ),
    }));
  }, []);

  const removeItem = useCallback((orderId: string, itemId: string) => {
    const ts = nowTimestamp();
    setState((prev) => ({
      ...prev,
      orders: prev.orders.map((o) =>
        o.id === orderId
          ? { ...o, items: o.items.filter((it) => it.id !== itemId), updated_at: ts }
          : o,
      ),
    }));
  }, []);

  const addPhoto = useCallback(
    (
      orderId: string,
      photo: Omit<AdvertisingDocPhoto, 'id' | 'created_at'> | Array<Omit<AdvertisingDocPhoto, 'id' | 'created_at'>>,
    ) => {
      const ts = nowTimestamp();
      const entries = (Array.isArray(photo) ? photo : [photo]).map((p) => ({
        ...p,
        id: uid('ph'),
        created_at: ts,
      }));
      setState((prev) => ({
        ...prev,
        orders: prev.orders.map((o) =>
          o.id === orderId ? { ...o, photos: [...o.photos, ...entries], updated_at: ts } : o,
        ),
      }));
    },
    [],
  );

  const removePhoto = useCallback((orderId: string, photoId: string) => {
    const ts = nowTimestamp();
    setState((prev) => ({
      ...prev,
      orders: prev.orders.map((o) =>
        o.id === orderId
          ? { ...o, photos: o.photos.filter((p) => p.id !== photoId), updated_at: ts }
          : o,
      ),
    }));
  }, []);

  const addPin = useCallback(
    (orderId: string, pin: Omit<AdvertisingDocPin, 'id' | 'created_at'>): AdvertisingDocPin => {
      const ts = nowTimestamp();
      const created: AdvertisingDocPin = { ...pin, id: uid('pin'), created_at: ts };
      setState((prev) => ({
        ...prev,
        orders: prev.orders.map((o) =>
          o.id === orderId ? { ...o, pins: [...o.pins, created], updated_at: ts } : o,
        ),
      }));
      return created;
    },
    [],
  );

  const completeOrder = useCallback((orderId: string, note?: string) => {
    const ts = nowTimestamp();
    setState((prev) => ({
      ...prev,
      orders: prev.orders.map((o) =>
        o.id === orderId
          ? {
              ...o,
              status: 'selesai',
              completed_at: ts,
              updated_at: ts,
              survey_notes: note ? `${o.survey_notes ? `${o.survey_notes}\n` : ''}[Selesai] ${note}` : o.survey_notes,
            }
          : o,
      ),
    }));
  }, []);

  const resetDemo = useCallback(() => {
    const fresh: StoredState = {
      orders: structuredClone(MOCK_ADV_ORDERS),
      tasks: structuredClone(MOCK_ADV_TASKS),
    };
    setState(fresh);
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(fresh));
    } catch {
      // ignore
    }
  }, []);

  return (
    <AdvertisingContext.Provider
      value={{
        orders: state.orders,
        tasks: state.tasks,
        staff: ADV_STAFF,
        printingOrders: MOCK_PRINTING_ORDERS,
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
