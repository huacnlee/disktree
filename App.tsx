import { mount } from "nsh";
import { App } from "./src/workspace/Workspace";
import { scanner } from "./src/state/runtime";

mount(() => <App scanner={scanner} />);
