// Windows ends the test backend without letting it clean up, so its throwaway MySQL is stopped from here.
import { stopLeftoverMysql } from "../apps/server/test/support/mysql";

export default () => stopLeftoverMysql("e2e");
