import type { CoreEventSink } from "../events";
import type { SettingsStore } from "../storage/settingsStore";
import type { TaskService } from "../tasks/taskService";
import { SharingService } from "./sharingService";

/** The home's sharing service, started once at boot (docs/sharing.md). */
export function startHomeSharing({
  settings,
  emit,
  tasks,
}: {
  settings: SettingsStore;
  emit: CoreEventSink;
  tasks: Pick<TaskService, "decisionBacklog" | "decisionBacklogCount">;
}): SharingService {
  return new SharingService({
    settings,
    emit,
    decisions: {
      list: (since, limit) => tasks.decisionBacklog(since, limit),
      count: (since) => tasks.decisionBacklogCount(since),
    },
  });
}
