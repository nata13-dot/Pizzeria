import type { CapacitorConfig } from "@capacitor/cli";

// Mismo paquete que la v1: la v2 se instala encima y conserva el registro de Firebase.
const config: CapacitorConfig = {
  appId: "com.nata13dot.pizzeriapos",
  appName: "Pizzería POS",
  webDir: "dist",
  backgroundColor: "#050505",
  plugins: {
    // Icono y color de los avisos que la app muestra cuando está abierta.
    LocalNotifications: { smallIcon: "ic_stat_pizza", iconColor: "#D81E2C" },
  },
};

export default config;
