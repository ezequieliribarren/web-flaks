-- FlaksBot 002: flujos, visitantes, prospectos, conversaciones, mensajes y derivaciones.

CREATE TABLE flows (
  id            BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  tenant_id     BIGINT UNSIGNED NOT NULL,
  key_name      VARCHAR(40)     NOT NULL,                  -- p. ej. 'web', 'tienda'
  label         VARCHAR(120)    NOT NULL,                  -- texto del botón inicial
  service       VARCHAR(80)     NULL,                      -- servicio de interés que se asigna al prospecto
  position      INT             NOT NULL DEFAULT 0,
  is_active     TINYINT(1)      NOT NULL DEFAULT 1,
  created_at    DATETIME        NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_flows_key (tenant_id, key_name),
  CONSTRAINT fk_flows_tenant FOREIGN KEY (tenant_id) REFERENCES tenants (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE flow_nodes (
  id         BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  tenant_id  BIGINT UNSIGNED NOT NULL,
  flow_id    BIGINT UNSIGNED NOT NULL,
  position   INT             NOT NULL DEFAULT 0,
  type       ENUM('message','options','question','handoff_human','handoff_whatsapp') NOT NULL,
  prompt     TEXT            NOT NULL,
  field      VARCHAR(40)     NULL,                         -- campo del prospecto que completa (name, company, phone…)
  validation ENUM('none','text','phone','email','url') NOT NULL DEFAULT 'text',
  required   TINYINT(1)      NOT NULL DEFAULT 0,
  options    JSON            NULL,                         -- botones de respuesta rápida
  PRIMARY KEY (id),
  KEY idx_flow_nodes_flow (flow_id, position),
  KEY idx_flow_nodes_tenant (tenant_id),
  CONSTRAINT fk_flow_nodes_flow FOREIGN KEY (flow_id) REFERENCES flows (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE visitors (
  id           BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  tenant_id    BIGINT UNSIGNED NOT NULL,
  token_hash   CHAR(64)        NOT NULL,                   -- SHA-256 del token (128 bits) guardado en el navegador
  first_url    VARCHAR(500)    NULL,
  referrer     VARCHAR(500)    NULL,
  utm          JSON            NULL,
  channel      VARCHAR(40)     NULL,
  ip_hash      CHAR(64)        NULL,
  user_agent   VARCHAR(255)    NULL,
  created_at   DATETIME        NOT NULL DEFAULT CURRENT_TIMESTAMP,
  last_seen_at DATETIME        NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_visitors_token (token_hash),
  KEY idx_visitors_tenant (tenant_id, created_at),
  CONSTRAINT fk_visitors_tenant FOREIGN KEY (tenant_id) REFERENCES tenants (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE leads (
  id               BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  tenant_id        BIGINT UNSIGNED NOT NULL,
  public_id        CHAR(24)        NOT NULL,
  visitor_id       BIGINT UNSIGNED NULL,
  name             VARCHAR(120)    NULL,
  company          VARCHAR(160)    NULL,
  industry         VARCHAR(160)    NULL,
  phone            VARCHAR(40)     NULL,
  email            VARCHAR(190)    NULL,
  service          VARCHAR(80)     NULL,
  need             TEXT            NULL,
  website          VARCHAR(255)    NULL,
  answers          JSON            NULL,
  summary          TEXT            NULL,
  stage            ENUM('new','qualified','contacted','quote_sent','follow_up','won','lost') NOT NULL DEFAULT 'new',
  assigned_user_id BIGINT UNSIGNED NULL,
  tags             JSON            NULL,
  consent_at       DATETIME        NULL,
  consent_text     VARCHAR(500)    NULL,
  consent_ip_hash  CHAR(64)        NULL,
  anonymized_at    DATETIME        NULL,
  created_at       DATETIME        NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at       DATETIME        NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_leads_public (public_id),
  KEY idx_leads_tenant_stage (tenant_id, stage),
  KEY idx_leads_tenant_created (tenant_id, created_at),
  KEY idx_leads_visitor (visitor_id),
  CONSTRAINT fk_leads_tenant FOREIGN KEY (tenant_id) REFERENCES tenants (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE conversations (
  id                  BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  tenant_id           BIGINT UNSIGNED NOT NULL,
  public_id           CHAR(24)        NOT NULL,
  visitor_id          BIGINT UNSIGNED NOT NULL,
  lead_id             BIGINT UNSIGNED NULL,
  flow_id             BIGINT UNSIGNED NULL,
  current_node_id     BIGINT UNSIGNED NULL,
  handler             ENUM('bot','human') NOT NULL DEFAULT 'bot',
  attention_status    ENUM('auto','pending_operator','human_active','whatsapp_requested','whatsapp_confirmed','closed') NOT NULL DEFAULT 'auto',
  assigned_user_id    BIGINT UNSIGNED NULL,
  start_url           VARCHAR(500)    NULL,
  unread_operator     INT UNSIGNED    NOT NULL DEFAULT 0,
  unread_visitor      INT UNSIGNED    NOT NULL DEFAULT 0,
  human_requested_at  DATETIME        NULL,
  first_human_reply_at DATETIME       NULL,
  started_at          DATETIME        NOT NULL DEFAULT CURRENT_TIMESTAMP,
  last_activity_at    DATETIME        NOT NULL DEFAULT CURRENT_TIMESTAMP,
  closed_at           DATETIME        NULL,
  PRIMARY KEY (id),
  UNIQUE KEY uq_conversations_public (public_id),
  KEY idx_conv_tenant_status (tenant_id, attention_status, last_activity_at),
  KEY idx_conv_visitor (visitor_id),
  KEY idx_conv_lead (lead_id),
  CONSTRAINT fk_conv_tenant FOREIGN KEY (tenant_id) REFERENCES tenants (id) ON DELETE CASCADE,
  CONSTRAINT fk_conv_visitor FOREIGN KEY (visitor_id) REFERENCES visitors (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE messages (
  id              BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  tenant_id       BIGINT UNSIGNED NOT NULL,
  conversation_id BIGINT UNSIGNED NOT NULL,
  sender          ENUM('visitor','bot','operator','system','note') NOT NULL,
  user_id         BIGINT UNSIGNED NULL,
  body            TEXT            NOT NULL,
  meta            JSON            NULL,
  created_at      DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  KEY idx_messages_conv (conversation_id, id),
  KEY idx_messages_tenant (tenant_id, created_at),
  CONSTRAINT fk_messages_conv FOREIGN KEY (conversation_id) REFERENCES conversations (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Tres hechos distintos, nunca mezclados: solicitud, clic y confirmación manual.
CREATE TABLE whatsapp_handoffs (
  id              BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  tenant_id       BIGINT UNSIGNED NOT NULL,
  conversation_id BIGINT UNSIGNED NOT NULL,
  lead_id         BIGINT UNSIGNED NULL,
  summary         TEXT            NULL,
  message_text    TEXT            NULL,
  requested_at    DATETIME        NOT NULL DEFAULT CURRENT_TIMESTAMP,
  clicked_at      DATETIME        NULL,
  confirmed_at    DATETIME        NULL,
  confirmed_by    BIGINT UNSIGNED NULL,
  PRIMARY KEY (id),
  KEY idx_wa_tenant (tenant_id, requested_at),
  KEY idx_wa_conv (conversation_id),
  CONSTRAINT fk_wa_conv FOREIGN KEY (conversation_id) REFERENCES conversations (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE events (
  id              BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  tenant_id       BIGINT UNSIGNED NOT NULL,
  conversation_id BIGINT UNSIGNED NULL,
  type            VARCHAR(60)     NOT NULL,
  meta            JSON            NULL,
  created_at      DATETIME        NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_events_tenant_type (tenant_id, type, created_at),
  KEY idx_events_conv (conversation_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE stage_history (
  id         BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  tenant_id  BIGINT UNSIGNED NOT NULL,
  lead_id    BIGINT UNSIGNED NOT NULL,
  from_stage VARCHAR(20)     NULL,
  to_stage   VARCHAR(20)     NOT NULL,
  user_id    BIGINT UNSIGNED NULL,
  note       VARCHAR(500)    NULL,
  created_at DATETIME        NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_stage_lead (lead_id, created_at),
  KEY idx_stage_tenant (tenant_id, created_at),
  CONSTRAINT fk_stage_lead FOREIGN KEY (lead_id) REFERENCES leads (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE quick_replies (
  id        BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  tenant_id BIGINT UNSIGNED NOT NULL,
  title     VARCHAR(80)     NOT NULL,
  body      TEXT            NOT NULL,
  position  INT             NOT NULL DEFAULT 0,
  PRIMARY KEY (id),
  KEY idx_quick_tenant (tenant_id, position),
  CONSTRAINT fk_quick_tenant FOREIGN KEY (tenant_id) REFERENCES tenants (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE notifications (
  id              BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  tenant_id       BIGINT UNSIGNED NOT NULL,
  user_id         BIGINT UNSIGNED NULL,                    -- NULL = para todos los operadores de la empresa
  type            VARCHAR(40)     NOT NULL,
  conversation_id BIGINT UNSIGNED NULL,
  payload         JSON            NULL,
  dedupe_key      VARCHAR(120)    NULL,
  read_at         DATETIME        NULL,
  emailed_at      DATETIME        NULL,
  created_at      DATETIME        NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_notif_dedupe (tenant_id, dedupe_key),
  KEY idx_notif_tenant (tenant_id, read_at, created_at),
  CONSTRAINT fk_notif_tenant FOREIGN KEY (tenant_id) REFERENCES tenants (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE conversation_notes (
  id              BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  tenant_id       BIGINT UNSIGNED NOT NULL,
  lead_id         BIGINT UNSIGNED NOT NULL,
  user_id         BIGINT UNSIGNED NULL,
  body            TEXT            NOT NULL,
  created_at      DATETIME        NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_notes_lead (lead_id, created_at),
  CONSTRAINT fk_notes_lead FOREIGN KEY (lead_id) REFERENCES leads (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
