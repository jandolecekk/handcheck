// The command line with stand-ins for the parts the test names in the environment.
import { main } from "../../src/cli.js";

process.exitCode = await main(process.argv.slice(2), { webDir: process.env.FAKE_WEB });
