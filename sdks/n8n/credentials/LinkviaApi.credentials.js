"use strict";

class LinkviaApi {
  constructor() {
    this.name = "linkviaApi";
    this.displayName = "Linkvia API";
    this.documentationUrl = "https://negocios.linkvia.com.ar/#/desarrolladores";
    this.properties = [
      {
        displayName: "Clave del bot o de API",
        name: "apiKey",
        type: "string",
        typeOptions: { password: true },
        default: "",
        placeholder: "lvb_…",
        description: "Mejor la clave del bot (lvb_…, en el panel: Seguridad y claves), que solo sirve para la API del bot. También anda la clave de API del negocio (lv_…). Hace falta para escribir con el nodo Linkvia.",
      },
      {
        displayName: "Secreto del webhook",
        name: "webhookSecret",
        type: "string",
        typeOptions: { password: true },
        default: "",
        placeholder: "whsec_…",
        description: "Para verificar que los eventos que recibe el Linkvia Trigger vienen de Linkvia.",
      },
      {
        displayName: "Dirección de la API",
        name: "apiUrl",
        type: "string",
        default: "https://app.linkvia.com.ar/api",
      },
    ];
    this.authenticate = {
      type: "generic",
      properties: { headers: { Authorization: "=Bearer {{$credentials.apiKey}}" } },
    };
    // "Probar" en la credencial: una ruta de la API del bot que no cambia nada, así anda también con
    // la clave del bot (lvb_…), que en /business recibe 403.
    this.test = { request: { baseURL: "={{$credentials.apiUrl}}", url: "/bot/v0/learnings" } };
  }
}

module.exports = { LinkviaApi };
