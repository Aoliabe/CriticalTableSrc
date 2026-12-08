// useFriends.ts — friends, requests and blocked people; one change may move someone from one list to another.
import { useEffect, useState } from "react";
import { api } from "../../shared/api";
import { useList, type ListPage } from "../../ui/useLoad";

export type Friend = { user_id: number; display_name: string };
type Answer = { friends: Friend[]; totalPages: number; totalItems: number };

const lists = (me: number, path: string, name = "") => async (page: number): Promise<ListPage<Friend>> => {
  const q = name ? `&q=${encodeURIComponent(name)}` : "";
  const d = await api.get<Answer>(`/api/friends/${path}${me}?page=${page}&pageLimit=10${q}`);
  return { rows: d.friends, totalPages: d.totalPages, total: d.totalItems };
};

export function useFriends(me: number) {
  // the friends list is searched by name; a new search starts again from the first page
  const [name, setName] = useState("");
  const [asked, setAsked] = useState("");
  useEffect(() => {
    const t = setTimeout(() => setAsked(name.trim()), 300);
    return () => clearTimeout(t);
  }, [name]);
  const friends = useList(lists(me, "", asked), [asked]);
  const { setPage } = friends;
  useEffect(() => setPage(1), [asked, setPage]);

  const incoming = useList(lists(me, "incoming/"));
  const outgoing = useList(lists(me, "outgoing/"));
  const blocked = useList(lists(me, "blocked/"));
  const reload = async () => { await Promise.all([friends.reload(), incoming.reload(), outgoing.reload(), blocked.reload()]); };
  const then = async <T>(asked: Promise<T>) => { const d = await asked; await reload(); return d; };

  return {
    friends, incoming, outgoing, blocked, name, setName, searched: !!asked, reload,
    request: (friendName: string) => then(api.post<{ message: string }>("/api/friends/request-by-name", { friendName })),
    answer: (fromId: number, accept: boolean) => then(api.post("/api/friends/respond", { requests: [{ fromId, accept }] })),
    cancel: (friendId: number) => then(api.post("/api/friends/cancel", { friendIds: [friendId] })),
    end: (friend_id: number) => then(api.post("/api/friends/unfriend", { friend_id })),
    /** By id (from a list) or by display name (typed). */
    block: (who: { user_id: number } | { name: string }) => then(api.post("/api/friends/block", who)),
    unblock: (user_id: number) => then(api.post("/api/friends/unblock", { user_id })),
  };
}
export type Friends = ReturnType<typeof useFriends>;
