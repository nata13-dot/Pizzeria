import type { ComponentType } from "react";
import type { HomeModule, Permission } from "../api/types";
import type { Route } from "../session/router";
import { AccountScreen } from "./Account";
import { CashScreen } from "./Cash";
import { CatalogScreen } from "./catalog/Catalog";
import { CustomersScreen } from "./Customers";
import { DashboardScreen } from "./Dashboard";
import { DeliveryScreen } from "./Delivery";
import { InventoryScreen } from "./inventory/Inventory";
import { KitchenScreen } from "./Kitchen";
import { NotificationsScreen } from "./Notifications";
import { OrdersScreen } from "./orders/Orders";
import { PosScreen } from "./pos/Pos";
import { ProductionScreen } from "./inventory/Production";
import { PurchasesScreen } from "./inventory/Purchases";
import { RecipesScreen } from "./catalog/Recipes";
import { ReportsScreen } from "./Reports";
import { SettingsScreen } from "./Settings";
import { UsersScreen } from "./Users";

export type ScreenProps = { route: Route };
/** icon: nombre base de Ionicons; activo se usa el relleno y si no, la versión "-outline". */
export type ModuleDef = { key: string; label: string; perms: Permission[] | null; group: "Día a día" | "Administración" | "Cuenta"; component: ComponentType<ScreenProps>; hidden?: boolean; icon: ModuleIcon };
export type ModuleIcon = "home" | "cart" | "receipt" | "flame" | "bicycle" | "cash" | "people" | "cube" | "bag-handle" | "layers" | "pizza" | "book" | "bar-chart" | "id-card" | "settings" | "person-circle" | "notifications";

export const modules: ModuleDef[] = [
  { key: "inicio", icon: "home", label: "Inicio", perms: ["reports.view"], group: "Día a día", component: DashboardScreen },
  { key: "vender", icon: "cart", label: "Vender", perms: ["pos.sell"], group: "Día a día", component: PosScreen },
  { key: "pedidos", icon: "receipt", label: "Pedidos", perms: ["orders.view", "pos.sell"], group: "Día a día", component: OrdersScreen },
  { key: "cocina", icon: "flame", label: "Cocina", perms: ["kitchen.use"], group: "Día a día", component: KitchenScreen },
  { key: "reparto", icon: "bicycle", label: "Reparto", perms: ["delivery.use", "delivery.assign"], group: "Día a día", component: DeliveryScreen },
  { key: "caja", icon: "cash", label: "Caja", perms: ["cash.operate", "cash.history"], group: "Día a día", component: CashScreen },
  { key: "clientes", icon: "people", label: "Clientes", perms: ["customers.manage"], group: "Día a día", component: CustomersScreen },
  { key: "inventario", icon: "cube", label: "Inventario", perms: ["inventory.view", "ingredients.manage"], group: "Administración", component: InventoryScreen },
  { key: "compras", icon: "bag-handle", label: "Compras", perms: ["purchases.manage"], group: "Administración", component: PurchasesScreen },
  { key: "produccion", icon: "layers", label: "Producción", perms: ["production.manage"], group: "Administración", component: ProductionScreen },
  { key: "menu", icon: "pizza", label: "Menú y precios", perms: ["catalog.manage"], group: "Administración", component: CatalogScreen },
  { key: "recetas", icon: "book", label: "Recetas", perms: ["recipes.manage"], group: "Administración", component: RecipesScreen },
  { key: "reportes", icon: "bar-chart", label: "Reportes", perms: ["reports.view"], group: "Administración", component: ReportsScreen },
  { key: "usuarios", icon: "id-card", label: "Usuarios", perms: ["users.manage"], group: "Administración", component: UsersScreen },
  { key: "ajustes", icon: "settings", label: "Ajustes del negocio", perms: ["settings.manage"], group: "Administración", component: SettingsScreen },
  { key: "cuenta", icon: "person-circle", label: "Mi cuenta y equipo", perms: null, group: "Cuenta", component: AccountScreen },
  { key: "avisos", icon: "notifications", label: "Avisos", perms: null, group: "Cuenta", component: NotificationsScreen, hidden: true },
];

const homeToKey: Record<HomeModule, string> = { dashboard: "inicio", pos: "vender", orders: "pedidos", kitchen: "cocina", delivery: "reparto", cash: "caja", inventory: "inventario" };
export const homeKey = (home: HomeModule) => homeToKey[home] ?? "vender";

/** Pantalla que corresponde al aviso tocado (data.screen de Firebase). */
export const screenFromPush: Record<string, string> = { kitchen: "cocina", delivery: "reparto", orders: "pedidos", inventory: "inventario", cash: "caja" };
