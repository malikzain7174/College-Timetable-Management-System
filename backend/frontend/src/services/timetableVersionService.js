import { api, apiUrl } from "../config/api";

const url = apiUrl("/api/timetable-versions");

export async function listTimetableVersions(sessionId) {
    return (await api.get(`${url}/${sessionId}`)).data.data;
}

export async function getPublishedTimetable(sessionId) {
    return (await api.get(`${url}/${sessionId}/published`)).data.data;
}

export async function saveTimetableDraft(sessionId, label) {
    return (await api.post(`${url}/${sessionId}/draft`, { Label: label })).data.data;
}

export async function publishTimetable(sessionId, label) {
    return (await api.post(`${url}/${sessionId}/publish`, { Label: label })).data.data;
}

export async function restoreTimetableVersion(sessionId, versionId) {
    return (await api.post(`${url}/${sessionId}/restore/${versionId}`)).data.data;
}
