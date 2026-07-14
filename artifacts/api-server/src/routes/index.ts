import { Router, type IRouter } from "express";
import healthRouter from "./health";
import inventoryRouter from "./inventory";
import listingsRouter from "./listings";
import offersRouter from "./offers";
import authRouter from "./auth";
import statsRouter from "./stats";

const router: IRouter = Router();

router.use(healthRouter);
router.use("/auth", authRouter);
router.use("/stats", statsRouter);
router.use("/inventory", inventoryRouter);
router.use("/listings", listingsRouter);
router.use("/offers", offersRouter);

export default router;
