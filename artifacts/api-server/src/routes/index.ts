import { Router, type IRouter } from "express";
import healthRouter    from "./health.js";
import inventoryRouter from "./inventory.js";
import listingsRouter  from "./listings.js";
import offersRouter    from "./offers.js";
import authRouter      from "./auth.js";
import statsRouter     from "./stats.js";
import tradesRouter    from "./trades.js";
import adminRouter     from "./admin.js";
import fraudRouter     from "./fraud.js";

const router: IRouter = Router();

router.use(healthRouter);
router.use("/auth",      authRouter);
router.use("/stats",     statsRouter);
router.use("/inventory", inventoryRouter);
router.use("/listings",  listingsRouter);
router.use("/offers",    offersRouter);
router.use("/trades",    tradesRouter);
router.use("/admin",     adminRouter);
router.use("/fraud",     fraudRouter);

export default router;
