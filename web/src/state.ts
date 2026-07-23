import { useCallback, useEffect, useRef, useState } from "react";
import { api, apiErrorText } from "./api";
import type {
  Health,
  ProjectDetail,
  ProjectSummary,
  WorkbenchEvent,
} from "./types";

export const useWorkbenchState = () => {
  const [health, setHealth] = useState<Health>({
    piConfigured: false,
    model: null,
    protocolVersion: 0,
    contractVersion: "",
    buildVersion: "",
    serverInstanceId: "",
    startedAt: "",
    capabilities: [],
  });
  const [projects, setProjects] = useState<ProjectSummary[]>([]);
  const [projectId, setProjectIdState] = useState("");
  const [detail, setDetail] = useState<ProjectDetail | null>(null);
  const [source, setSource] = useState("");
  const [events, setEvents] = useState<WorkbenchEvent[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [connected, setConnected] = useState(false);
  const [healthCompatible, setHealthCompatible] = useState(false);
  const activeProjectRef = useRef(projectId);
  useEffect(() => {
    activeProjectRef.current = projectId;
  }, [projectId]);

  const refreshProjects = useCallback(async () => {
    const list = await api.projects();
    setProjects(list);
    setProjectIdState((current) => {
      const saved = localStorage.getItem("workbench.projectId");
      return list.some((project) => project.projectId === current)
        ? current
        : list.some((project) => project.projectId === saved)
          ? saved!
          : (list[0]?.projectId ?? "");
    });
  }, []);

  const refreshDetail = useCallback(async (id: string) => {
    if (!id) {
      setDetail(null);
      setSource("");
      return;
    }
    const next = await api.project(id);
    if (activeProjectRef.current !== id) return;
    setDetail(next);
    try {
      const normalized = await api.artifact(id, "source/normalized.md");
      if (activeProjectRef.current === id) setSource(normalized);
    } catch {
      if (activeProjectRef.current === id) setSource("");
    }
  }, []);

  useEffect(() => {
    void Promise.allSettled([api.health(), api.projects()])
      .then(([healthResult, projectsResult]) => {
        if (healthResult.status === "fulfilled") {
          setHealth(healthResult.value);
          setHealthCompatible(true);
        } else {
          setHealthCompatible(false);
          setError(apiErrorText(healthResult.reason));
        }
        if (projectsResult.status === "rejected") throw projectsResult.reason;
        const list = projectsResult.value;
        setProjects(list);
        const saved = localStorage.getItem("workbench.projectId");
        setProjectIdState(
          list.some((project) => project.projectId === saved)
            ? saved!
            : (list[0]?.projectId ?? ""),
        );
      })
      .catch((reason: unknown) => setError(apiErrorText(reason)))
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => {
    if (!projectId) return;
    localStorage.setItem("workbench.projectId", projectId);
    let cancelled = false;
    void api
      .project(projectId)
      .then(async (next) => {
        if (cancelled || activeProjectRef.current !== projectId) return;
        setDetail(next);
        try {
          const normalized = await api.artifact(
            projectId,
            "source/normalized.md",
          );
          if (!cancelled && activeProjectRef.current === projectId) setSource(normalized);
        } catch {
          if (!cancelled) setSource("");
        }
      })
      .catch((reason: unknown) => {
        if (!cancelled) setError(apiErrorText(reason));
      });
    const closeEvents = api.openEvents(
      projectId,
      (event) => {
        setEvents((current) => [...current.slice(-199), event]);
        if (event.type !== "job.log" && event.type !== "agent.delta") {
          void refreshDetail(projectId).catch(() => undefined);
        }
      },
      setConnected,
    );
    return () => {
      cancelled = true;
      closeEvents();
    };
  }, [projectId, refreshDetail]);

  const selectProject = useCallback((id: string) => {
    setEvents([]);
    setDetail(null);
    setSource("");
    setProjectIdState(id);
  }, []);
  const refreshCurrentDetail = useCallback(
    () => refreshDetail(projectId),
    [projectId, refreshDetail],
  );

  return {
    health,
    healthCompatible,
    projects,
    projectId,
    detail,
    source,
    events,
    loading,
    error,
    connected,
    setProjectId: selectProject,
    refreshProjects,
    refreshDetail: refreshCurrentDetail,
  };
};
