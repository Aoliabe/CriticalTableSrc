import { mount } from "../ui/mount";
import { ResetPage } from "./ResetPage";

const token = new URLSearchParams(location.hash.slice(1)).get("token") ?? "";
history.replaceState(null, "", location.pathname);           // the token doesn't stay in the address bar

mount(<ResetPage token={token} />);
