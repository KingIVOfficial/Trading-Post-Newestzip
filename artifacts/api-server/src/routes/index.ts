import { Router, type IRouter } from "express";
import healthRouter from "./health";
import inventoryRouter from "./inventory";
import listingsRouter from "./listings";
import offersRouter from "./offers";

const router: IRouter = Router();

router.use(healthRouter);
router.use("/inventory", inventoryRouter);
router.use("/listings", listingsRouter);
router.use("/offers", offersRouter);

export default router;
