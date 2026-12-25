import { renderToString } from "react-dom/server";
import App from "./App";
import Balance from "./pages/Balance";
import type { Environment } from "./environment";
export { contractInfo, findContract, infoFor, pageInfo } from "./seo";
export { routes } from "./routes";
export function render(environment: Environment) {
  return renderToString(
    <App environment={environment} BalancePage={Balance} />,
  );
}
