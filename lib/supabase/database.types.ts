
export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[]

export type Database = {
  
  "graphql_public": {
          Tables: {
            [_ in never]: never
          }
          Views: {
            [_ in never]: never
          }
          Functions: {
            "graphql":
{ Args: { "extensions"?: Json,"operationName"?: string,"query"?: string,"variables"?: Json }; Returns: Json
                           }
          }
          Enums: {
            [_ in never]: never
          }
          CompositeTypes: {
            [_ in never]: never
          }
        },"public": {
          Tables: {
            "ai_usage": {
                  Row: {
                    "cache_hit": boolean,"created_at": string,"id": string,"ip_hash": string | null,"is_public": boolean,"kind": Database["public"]['Enums']["ai_kind"],"query_summary": string | null,"session_key": string | null,"store_id": string | null,"user_id": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "cache_hit"?: boolean,"created_at"?: string,"id"?: string,"ip_hash"?: string | null,"is_public": boolean,"kind": Database["public"]['Enums']["ai_kind"],"query_summary"?: string | null,"session_key"?: string | null,"store_id"?: string | null,"user_id"?: string | null
                  }
                  Update: {
                    "cache_hit"?: boolean,"created_at"?: string,"id"?: string,"ip_hash"?: string | null,"is_public"?: boolean,"kind"?: Database["public"]['Enums']["ai_kind"],"query_summary"?: string | null,"session_key"?: string | null,"store_id"?: string | null,"user_id"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "ai_usage_store_id_fkey"
      columns: ["store_id"]
isOneToOne: false
      referencedRelation: "stores"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "ai_usage_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"audit_logs": {
                  Row: {
                    "action": string,"actor_id": string | null,"actor_is_admin": boolean,"created_at": string,"detail": NonNullable<Json>,"id": number,"store_id": string | null,"target_id": string | null,"target_table": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "action": string,"actor_id"?: string | null,"actor_is_admin"?: boolean,"created_at"?: string,"detail"?: NonNullable<Json>,"id"?: never,"store_id"?: string | null,"target_id"?: string | null,"target_table"?: string | null
                  }
                  Update: {
                    "action"?: string,"actor_id"?: string | null,"actor_is_admin"?: boolean,"created_at"?: string,"detail"?: NonNullable<Json>,"id"?: never,"store_id"?: string | null,"target_id"?: string | null,"target_table"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "audit_logs_actor_id_fkey"
      columns: ["actor_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "audit_logs_store_id_fkey"
      columns: ["store_id"]
isOneToOne: false
      referencedRelation: "stores"
      referencedColumns: ["id"]
    }
                  ]
                },"billing_secrets": {
                  Row: {
                    "billing_key": string,"store_id": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "billing_key": string,"store_id": string,"updated_at"?: string
                  }
                  Update: {
                    "billing_key"?: string,"store_id"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "billing_secrets_store_id_fkey"
      columns: ["store_id"]
isOneToOne: true
      referencedRelation: "stores"
      referencedColumns: ["id"]
    }
                  ]
                },"books": {
                  Row: {
                    "author": string | null,"available_qty": number | null,"avg_cost": number | null,"book_code": string,"created_at": string,"created_by": string | null,"default_supplier_id": string | null,"id": string,"import_batch": string | null,"import_qty": number | null,"is_active": boolean,"isbn13": string | null,"last_cost": number | null,"list_price": number | null,"memo": string | null,"negative_since": string | null,"on_hand_qty": number,"price": number,"publisher": string | null,"reserved_qty": number,"safety_stock": number,"store_id": string,"tags": (string)[],"title": string,"updated_at": string,"variant_label": string | null,"yes24_goods_no": string | null,"is_low_stock": boolean | null
                  }
                  ComputedFields: "is_low_stock"
                  Insert: {
                    "author"?: string | null,"available_qty"?: never,"avg_cost"?: number | null,"book_code": string,"created_at"?: string,"created_by"?: string | null,"default_supplier_id"?: string | null,"id"?: string,"import_batch"?: string | null,"import_qty"?: number | null,"is_active"?: boolean,"isbn13"?: string | null,"last_cost"?: number | null,"list_price"?: number | null,"memo"?: string | null,"negative_since"?: string | null,"on_hand_qty"?: number,"price": number,"publisher"?: string | null,"reserved_qty"?: number,"safety_stock"?: number,"store_id": string,"tags"?: (string)[],"title": string,"updated_at"?: string,"variant_label"?: string | null,"yes24_goods_no"?: string | null
                  }
                  Update: {
                    "author"?: string | null,"available_qty"?: never,"avg_cost"?: number | null,"book_code"?: string,"created_at"?: string,"created_by"?: string | null,"default_supplier_id"?: string | null,"id"?: string,"import_batch"?: string | null,"import_qty"?: number | null,"is_active"?: boolean,"isbn13"?: string | null,"last_cost"?: number | null,"list_price"?: number | null,"memo"?: string | null,"negative_since"?: string | null,"on_hand_qty"?: number,"price"?: number,"publisher"?: string | null,"reserved_qty"?: number,"safety_stock"?: number,"store_id"?: string,"tags"?: (string)[],"title"?: string,"updated_at"?: string,"variant_label"?: string | null,"yes24_goods_no"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "books_created_by_fkey"
      columns: ["created_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "books_store_id_default_supplier_id_fkey"
      columns: ["store_id","default_supplier_id"]
isOneToOne: false
      referencedRelation: "suppliers"
      referencedColumns: ["store_id","id"]
    },{
      foreignKeyName: "books_store_id_fkey"
      columns: ["store_id"]
isOneToOne: false
      referencedRelation: "stores"
      referencedColumns: ["id"]
    }
                  ]
                },"contents": {
                  Row: {
                    "ai_generated": boolean,"audience": string | null,"author_id": string,"body": string,"book_id": string,"channel": Database["public"]['Enums']["content_channel"],"created_at": string,"id": string,"memo": string | null,"store_id": string,"tone": string | null,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "ai_generated"?: boolean,"audience"?: string | null,"author_id"?: string,"body": string,"book_id": string,"channel": Database["public"]['Enums']["content_channel"],"created_at"?: string,"id"?: string,"memo"?: string | null,"store_id": string,"tone"?: string | null,"updated_at"?: string
                  }
                  Update: {
                    "ai_generated"?: boolean,"audience"?: string | null,"author_id"?: string,"body"?: string,"book_id"?: string,"channel"?: Database["public"]['Enums']["content_channel"],"created_at"?: string,"id"?: string,"memo"?: string | null,"store_id"?: string,"tone"?: string | null,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "contents_author_id_fkey"
      columns: ["author_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "contents_store_id_book_id_fkey"
      columns: ["store_id","book_id"]
isOneToOne: false
      referencedRelation: "books"
      referencedColumns: ["store_id","id"]
    }
                  ]
                },"customers": {
                  Row: {
                    "created_at": string,"email": string | null,"favorite_genres": (string)[],"id": string,"last_order_at": string | null,"marketing_opt_in": boolean,"marketing_opt_in_at": string | null,"memo": string | null,"merged_into": string | null,"name": string,"phone": string | null,"phone_normalized": string | null,"store_id": string,"total_amount": number,"total_orders": number,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"email"?: string | null,"favorite_genres"?: (string)[],"id"?: string,"last_order_at"?: string | null,"marketing_opt_in"?: boolean,"marketing_opt_in_at"?: string | null,"memo"?: string | null,"merged_into"?: string | null,"name": string,"phone"?: string | null,"phone_normalized"?: string | null,"store_id": string,"total_amount"?: number,"total_orders"?: number,"updated_at"?: string
                  }
                  Update: {
                    "created_at"?: string,"email"?: string | null,"favorite_genres"?: (string)[],"id"?: string,"last_order_at"?: string | null,"marketing_opt_in"?: boolean,"marketing_opt_in_at"?: string | null,"memo"?: string | null,"merged_into"?: string | null,"name"?: string,"phone"?: string | null,"phone_normalized"?: string | null,"store_id"?: string,"total_amount"?: number,"total_orders"?: number,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "customers_store_id_fkey"
      columns: ["store_id"]
isOneToOne: false
      referencedRelation: "stores"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "customers_store_id_merged_into_fkey"
      columns: ["store_id","merged_into"]
isOneToOne: false
      referencedRelation: "customers"
      referencedColumns: ["store_id","id"]
    }
                  ]
                },"external_daily_calls": {
                  Row: {
                    "count": number,"day": string,"service": string
                  }
                  ComputedFields: never
                  Insert: {
                    "count": number,"day": string,"service": string
                  }
                  Update: {
                    "count"?: number,"day"?: string,"service"?: string
                  }
                  Relationships: [
                    
                  ]
                },"external_errors": {
                  Row: {
                    "created_at": string,"detail": string,"id": number,"service": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"detail": string,"id"?: never,"service": string
                  }
                  Update: {
                    "created_at"?: string,"detail"?: string,"id"?: never,"service"?: string
                  }
                  Relationships: [
                    
                  ]
                },"invitations": {
                  Row: {
                    "accepted_at": string | null,"canceled_at": string | null,"created_at": string,"email": string,"expired_at": string | null,"expires_at": string,"id": string,"invited_by": string | null,"role": Database["public"]['Enums']["member_role"],"store_id": string,"token_hash": string
                  }
                  ComputedFields: never
                  Insert: {
                    "accepted_at"?: string | null,"canceled_at"?: string | null,"created_at"?: string,"email": string,"expired_at"?: string | null,"expires_at": string,"id"?: string,"invited_by"?: string | null,"role"?: Database["public"]['Enums']["member_role"],"store_id": string,"token_hash": string
                  }
                  Update: {
                    "accepted_at"?: string | null,"canceled_at"?: string | null,"created_at"?: string,"email"?: string,"expired_at"?: string | null,"expires_at"?: string,"id"?: string,"invited_by"?: string | null,"role"?: Database["public"]['Enums']["member_role"],"store_id"?: string,"token_hash"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "invitations_invited_by_fkey"
      columns: ["invited_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "invitations_store_id_fkey"
      columns: ["store_id"]
isOneToOne: false
      referencedRelation: "stores"
      referencedColumns: ["id"]
    }
                  ]
                },"invoices": {
                  Row: {
                    "amount": number,"created_at": string,"failure_code": string | null,"id": string,"paid_at": string | null,"period": string,"plan_id": string | null,"provider_payment_id": string | null,"refunded_at": string | null,"status": Database["public"]['Enums']["invoice_status"],"store_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "amount": number,"created_at"?: string,"failure_code"?: string | null,"id"?: string,"paid_at"?: string | null,"period": string,"plan_id"?: string | null,"provider_payment_id"?: string | null,"refunded_at"?: string | null,"status"?: Database["public"]['Enums']["invoice_status"],"store_id": string
                  }
                  Update: {
                    "amount"?: number,"created_at"?: string,"failure_code"?: string | null,"id"?: string,"paid_at"?: string | null,"period"?: string,"plan_id"?: string | null,"provider_payment_id"?: string | null,"refunded_at"?: string | null,"status"?: Database["public"]['Enums']["invoice_status"],"store_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "invoices_plan_id_fkey"
      columns: ["plan_id"]
isOneToOne: false
      referencedRelation: "plans"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "invoices_store_id_fkey"
      columns: ["store_id"]
isOneToOne: false
      referencedRelation: "stores"
      referencedColumns: ["id"]
    }
                  ]
                },"memberships": {
                  Row: {
                    "created_at": string,"id": string,"invited_by": string | null,"removed_at": string | null,"role": Database["public"]['Enums']["member_role"],"status": Database["public"]['Enums']["member_status"],"store_id": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"id"?: string,"invited_by"?: string | null,"removed_at"?: string | null,"role": Database["public"]['Enums']["member_role"],"status"?: Database["public"]['Enums']["member_status"],"store_id": string,"user_id": string
                  }
                  Update: {
                    "created_at"?: string,"id"?: string,"invited_by"?: string | null,"removed_at"?: string | null,"role"?: Database["public"]['Enums']["member_role"],"status"?: Database["public"]['Enums']["member_status"],"store_id"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "memberships_invited_by_fkey"
      columns: ["invited_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "memberships_store_id_fkey"
      columns: ["store_id"]
isOneToOne: false
      referencedRelation: "stores"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "memberships_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"notices": {
                  Row: {
                    "body": string,"created_at": string,"created_by": string | null,"ends_at": string | null,"id": string,"starts_at": string,"title": string
                  }
                  ComputedFields: never
                  Insert: {
                    "body": string,"created_at"?: string,"created_by"?: string | null,"ends_at"?: string | null,"id"?: string,"starts_at"?: string,"title": string
                  }
                  Update: {
                    "body"?: string,"created_at"?: string,"created_by"?: string | null,"ends_at"?: string | null,"id"?: string,"starts_at"?: string,"title"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "notices_created_by_fkey"
      columns: ["created_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"order_events": {
                  Row: {
                    "actor_id": string,"created_at": string,"from_status": Database["public"]['Enums']["order_status"] | null,"id": string,"note": string | null,"order_id": string,"store_id": string,"to_status": Database["public"]['Enums']["order_status"] | null
                  }
                  ComputedFields: never
                  Insert: {
                    "actor_id": string,"created_at"?: string,"from_status"?: Database["public"]['Enums']["order_status"] | null,"id"?: string,"note"?: string | null,"order_id": string,"store_id": string,"to_status"?: Database["public"]['Enums']["order_status"] | null
                  }
                  Update: {
                    "actor_id"?: string,"created_at"?: string,"from_status"?: Database["public"]['Enums']["order_status"] | null,"id"?: string,"note"?: string | null,"order_id"?: string,"store_id"?: string,"to_status"?: Database["public"]['Enums']["order_status"] | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "order_events_actor_id_fkey"
      columns: ["actor_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "order_events_store_id_order_id_fkey"
      columns: ["store_id","order_id"]
isOneToOne: false
      referencedRelation: "orders"
      referencedColumns: ["store_id","id"]
    },{
      foreignKeyName: "order_events_store_id_order_id_fkey"
      columns: ["store_id","order_id"]
isOneToOne: false
      referencedRelation: "v_order_overview"
      referencedColumns: ["store_id","id"]
    }
                  ]
                },"order_items": {
                  Row: {
                    "book_id": string,"expected_at": string | null,"id": string,"order_id": string,"purchase_memo": string | null,"purchase_ordered_at": string | null,"quantity": number,"reserved_qty": number,"store_id": string,"supplier_id": string | null,"unit_price": number
                  }
                  ComputedFields: never
                  Insert: {
                    "book_id": string,"expected_at"?: string | null,"id"?: string,"order_id": string,"purchase_memo"?: string | null,"purchase_ordered_at"?: string | null,"quantity": number,"reserved_qty"?: number,"store_id": string,"supplier_id"?: string | null,"unit_price": number
                  }
                  Update: {
                    "book_id"?: string,"expected_at"?: string | null,"id"?: string,"order_id"?: string,"purchase_memo"?: string | null,"purchase_ordered_at"?: string | null,"quantity"?: number,"reserved_qty"?: number,"store_id"?: string,"supplier_id"?: string | null,"unit_price"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "order_items_store_id_book_id_fkey"
      columns: ["store_id","book_id"]
isOneToOne: false
      referencedRelation: "books"
      referencedColumns: ["store_id","id"]
    },{
      foreignKeyName: "order_items_store_id_order_id_fkey"
      columns: ["store_id","order_id"]
isOneToOne: false
      referencedRelation: "orders"
      referencedColumns: ["store_id","id"]
    },{
      foreignKeyName: "order_items_store_id_order_id_fkey"
      columns: ["store_id","order_id"]
isOneToOne: false
      referencedRelation: "v_order_overview"
      referencedColumns: ["store_id","id"]
    },{
      foreignKeyName: "order_items_store_id_supplier_id_fkey"
      columns: ["store_id","supplier_id"]
isOneToOne: false
      referencedRelation: "suppliers"
      referencedColumns: ["store_id","id"]
    }
                  ]
                },"orders": {
                  Row: {
                    "assignee_id": string | null,"cancel_reason": string | null,"canceled_at": string | null,"channel": Database["public"]['Enums']["order_channel"],"completed_at": string | null,"created_at": string,"created_by": string,"customer_id": string,"id": string,"idempotency_key": string,"memo": string | null,"order_no": string,"ready_at": string | null,"returned_at": string | null,"status": Database["public"]['Enums']["order_status"],"store_id": string,"total_amount": number,"updated_at": string,"is_overdue": boolean | null
                  }
                  ComputedFields: "is_overdue"
                  Insert: {
                    "assignee_id"?: string | null,"cancel_reason"?: string | null,"canceled_at"?: string | null,"channel": Database["public"]['Enums']["order_channel"],"completed_at"?: string | null,"created_at"?: string,"created_by": string,"customer_id": string,"id"?: string,"idempotency_key": string,"memo"?: string | null,"order_no": string,"ready_at"?: string | null,"returned_at"?: string | null,"status"?: Database["public"]['Enums']["order_status"],"store_id": string,"total_amount"?: number,"updated_at"?: string
                  }
                  Update: {
                    "assignee_id"?: string | null,"cancel_reason"?: string | null,"canceled_at"?: string | null,"channel"?: Database["public"]['Enums']["order_channel"],"completed_at"?: string | null,"created_at"?: string,"created_by"?: string,"customer_id"?: string,"id"?: string,"idempotency_key"?: string,"memo"?: string | null,"order_no"?: string,"ready_at"?: string | null,"returned_at"?: string | null,"status"?: Database["public"]['Enums']["order_status"],"store_id"?: string,"total_amount"?: number,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "orders_assignee_id_fkey"
      columns: ["assignee_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "orders_created_by_fkey"
      columns: ["created_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "orders_store_id_customer_id_fkey"
      columns: ["store_id","customer_id"]
isOneToOne: false
      referencedRelation: "customers"
      referencedColumns: ["store_id","id"]
    },{
      foreignKeyName: "orders_store_id_fkey"
      columns: ["store_id"]
isOneToOne: false
      referencedRelation: "stores"
      referencedColumns: ["id"]
    }
                  ]
                },"ownership_transfers": {
                  Row: {
                    "created_at": string,"decided_at": string | null,"expires_at": string,"from_user_id": string,"id": string,"status": Database["public"]['Enums']["transfer_status"],"store_id": string,"to_user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"decided_at"?: string | null,"expires_at": string,"from_user_id": string,"id"?: string,"status"?: Database["public"]['Enums']["transfer_status"],"store_id": string,"to_user_id": string
                  }
                  Update: {
                    "created_at"?: string,"decided_at"?: string | null,"expires_at"?: string,"from_user_id"?: string,"id"?: string,"status"?: Database["public"]['Enums']["transfer_status"],"store_id"?: string,"to_user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "ownership_transfers_from_user_id_fkey"
      columns: ["from_user_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "ownership_transfers_store_id_fkey"
      columns: ["store_id"]
isOneToOne: false
      referencedRelation: "stores"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "ownership_transfers_to_user_id_fkey"
      columns: ["to_user_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"plans": {
                  Row: {
                    "features": NonNullable<Json>,"id": string,"is_public": boolean,"max_ai_per_month": number,"max_books": number | null,"max_members": number,"monthly_price": number,"name": string
                  }
                  ComputedFields: never
                  Insert: {
                    "features"?: NonNullable<Json>,"id": string,"is_public"?: boolean,"max_ai_per_month": number,"max_books"?: number | null,"max_members": number,"monthly_price"?: number,"name": string
                  }
                  Update: {
                    "features"?: NonNullable<Json>,"id"?: string,"is_public"?: boolean,"max_ai_per_month"?: number,"max_books"?: number | null,"max_members"?: number,"monthly_price"?: number,"name"?: string
                  }
                  Relationships: [
                    
                  ]
                },"platform_admins": {
                  Row: {
                    "created_at": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"user_id": string
                  }
                  Update: {
                    "created_at"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "platform_admins_user_id_fkey"
      columns: ["user_id"]
isOneToOne: true
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"platform_settings": {
                  Row: {
                    "billing_enabled": boolean,"default_plan_id": string,"id": boolean,"reserved_slugs": (string)[],"updated_at": string,"yes24_data_to_ai": boolean
                  }
                  ComputedFields: never
                  Insert: {
                    "billing_enabled"?: boolean,"default_plan_id"?: string,"id"?: boolean,"reserved_slugs"?: (string)[],"updated_at"?: string,"yes24_data_to_ai"?: boolean
                  }
                  Update: {
                    "billing_enabled"?: boolean,"default_plan_id"?: string,"id"?: boolean,"reserved_slugs"?: (string)[],"updated_at"?: string,"yes24_data_to_ai"?: boolean
                  }
                  Relationships: [
                    {
      foreignKeyName: "platform_settings_default_plan_id_fkey"
      columns: ["default_plan_id"]
isOneToOne: false
      referencedRelation: "plans"
      referencedColumns: ["id"]
    }
                  ]
                },"profiles": {
                  Row: {
                    "created_at": string,"display_name": string,"email": string,"id": string,"phone": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"display_name": string,"email": string,"id": string,"phone"?: string | null
                  }
                  Update: {
                    "created_at"?: string,"display_name"?: string,"email"?: string,"id"?: string,"phone"?: string | null
                  }
                  Relationships: [
                    
                  ]
                },"purchase_order_items": {
                  Row: {
                    "book_id": string,"id": string,"line_no": number,"list_price": number | null,"memo": string | null,"po_id": string,"qty": number,"store_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "book_id": string,"id"?: string,"line_no": number,"list_price"?: number | null,"memo"?: string | null,"po_id": string,"qty": number,"store_id": string
                  }
                  Update: {
                    "book_id"?: string,"id"?: string,"line_no"?: number,"list_price"?: number | null,"memo"?: string | null,"po_id"?: string,"qty"?: number,"store_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "purchase_order_items_store_id_book_id_fkey"
      columns: ["store_id","book_id"]
isOneToOne: false
      referencedRelation: "books"
      referencedColumns: ["store_id","id"]
    },{
      foreignKeyName: "purchase_order_items_store_id_po_id_fkey"
      columns: ["store_id","po_id"]
isOneToOne: false
      referencedRelation: "purchase_orders"
      referencedColumns: ["store_id","id"]
    }
                  ]
                },"purchase_orders": {
                  Row: {
                    "cancel_reason": string | null,"canceled_at": string | null,"created_at": string,"created_by": string,"expected_at": string | null,"id": string,"idempotency_key": string,"memo": string | null,"ordered_at": string | null,"po_no": string,"status": Database["public"]['Enums']["po_status"],"store_id": string,"supplier_id": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "cancel_reason"?: string | null,"canceled_at"?: string | null,"created_at"?: string,"created_by": string,"expected_at"?: string | null,"id"?: string,"idempotency_key": string,"memo"?: string | null,"ordered_at"?: string | null,"po_no": string,"status"?: Database["public"]['Enums']["po_status"],"store_id": string,"supplier_id": string,"updated_at"?: string
                  }
                  Update: {
                    "cancel_reason"?: string | null,"canceled_at"?: string | null,"created_at"?: string,"created_by"?: string,"expected_at"?: string | null,"id"?: string,"idempotency_key"?: string,"memo"?: string | null,"ordered_at"?: string | null,"po_no"?: string,"status"?: Database["public"]['Enums']["po_status"],"store_id"?: string,"supplier_id"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "purchase_orders_created_by_fkey"
      columns: ["created_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "purchase_orders_store_id_fkey"
      columns: ["store_id"]
isOneToOne: false
      referencedRelation: "stores"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "purchase_orders_store_id_supplier_id_fkey"
      columns: ["store_id","supplier_id"]
isOneToOne: false
      referencedRelation: "suppliers"
      referencedColumns: ["store_id","id"]
    }
                  ]
                },"ranking_cache": {
                  Row: {
                    "category": string,"expires_at": string,"fetched_at": string,"id": string,"kind": string,"payload": NonNullable<Json>,"period": string
                  }
                  ComputedFields: never
                  Insert: {
                    "category"?: string,"expires_at": string,"fetched_at"?: string,"id"?: string,"kind": string,"payload": NonNullable<Json>,"period": string
                  }
                  Update: {
                    "category"?: string,"expires_at"?: string,"fetched_at"?: string,"id"?: string,"kind"?: string,"payload"?: NonNullable<Json>,"period"?: string
                  }
                  Relationships: [
                    
                  ]
                },"receipt_items": {
                  Row: {
                    "book_id": string,"id": string,"list_price": number | null,"purchase_rate": number | null,"qty": number,"receipt_id": string,"store_id": string,"unit_cost": number | null
                  }
                  ComputedFields: never
                  Insert: {
                    "book_id": string,"id"?: string,"list_price"?: number | null,"purchase_rate"?: number | null,"qty": number,"receipt_id": string,"store_id": string,"unit_cost"?: number | null
                  }
                  Update: {
                    "book_id"?: string,"id"?: string,"list_price"?: number | null,"purchase_rate"?: number | null,"qty"?: number,"receipt_id"?: string,"store_id"?: string,"unit_cost"?: number | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "receipt_items_store_id_book_id_fkey"
      columns: ["store_id","book_id"]
isOneToOne: false
      referencedRelation: "books"
      referencedColumns: ["store_id","id"]
    },{
      foreignKeyName: "receipt_items_store_id_receipt_id_fkey"
      columns: ["store_id","receipt_id"]
isOneToOne: false
      referencedRelation: "receipts"
      referencedColumns: ["store_id","id"]
    }
                  ]
                },"receipts": {
                  Row: {
                    "actor_id": string,"cancel_reason": string | null,"canceled_at": string | null,"canceled_by": string | null,"created_at": string,"id": string,"idempotency_key": string | null,"invoice_no": string | null,"memo": string | null,"received_at": string,"store_id": string,"supplier_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "actor_id": string,"cancel_reason"?: string | null,"canceled_at"?: string | null,"canceled_by"?: string | null,"created_at"?: string,"id"?: string,"idempotency_key"?: string | null,"invoice_no"?: string | null,"memo"?: string | null,"received_at"?: string,"store_id": string,"supplier_id": string
                  }
                  Update: {
                    "actor_id"?: string,"cancel_reason"?: string | null,"canceled_at"?: string | null,"canceled_by"?: string | null,"created_at"?: string,"id"?: string,"idempotency_key"?: string | null,"invoice_no"?: string | null,"memo"?: string | null,"received_at"?: string,"store_id"?: string,"supplier_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "receipts_actor_id_fkey"
      columns: ["actor_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "receipts_canceled_by_fkey"
      columns: ["canceled_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "receipts_store_id_fkey"
      columns: ["store_id"]
isOneToOne: false
      referencedRelation: "stores"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "receipts_store_id_supplier_id_fkey"
      columns: ["store_id","supplier_id"]
isOneToOne: false
      referencedRelation: "suppliers"
      referencedColumns: ["store_id","id"]
    }
                  ]
                },"restock_watches": {
                  Row: {
                    "book_id": string,"created_at": string,"customer_id": string,"id": string,"notified_at": string | null,"store_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "book_id": string,"created_at"?: string,"customer_id": string,"id"?: string,"notified_at"?: string | null,"store_id": string
                  }
                  Update: {
                    "book_id"?: string,"created_at"?: string,"customer_id"?: string,"id"?: string,"notified_at"?: string | null,"store_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "restock_watches_store_id_book_id_fkey"
      columns: ["store_id","book_id"]
isOneToOne: false
      referencedRelation: "books"
      referencedColumns: ["store_id","id"]
    },{
      foreignKeyName: "restock_watches_store_id_customer_id_fkey"
      columns: ["store_id","customer_id"]
isOneToOne: false
      referencedRelation: "customers"
      referencedColumns: ["store_id","id"]
    }
                  ]
                },"returns": {
                  Row: {
                    "actor_id": string,"book_id": string,"created_at": string,"id": string,"idempotency_key": string | null,"quantity": number,"reason": string,"refund_amount": number,"restock_qty": number,"sale_id": string,"store_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "actor_id": string,"book_id": string,"created_at"?: string,"id"?: string,"idempotency_key"?: string | null,"quantity": number,"reason": string,"refund_amount"?: number,"restock_qty"?: number,"sale_id": string,"store_id": string
                  }
                  Update: {
                    "actor_id"?: string,"book_id"?: string,"created_at"?: string,"id"?: string,"idempotency_key"?: string | null,"quantity"?: number,"reason"?: string,"refund_amount"?: number,"restock_qty"?: number,"sale_id"?: string,"store_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "returns_actor_id_fkey"
      columns: ["actor_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "returns_store_id_book_id_fkey"
      columns: ["store_id","book_id"]
isOneToOne: false
      referencedRelation: "books"
      referencedColumns: ["store_id","id"]
    },{
      foreignKeyName: "returns_store_id_sale_id_fkey"
      columns: ["store_id","sale_id"]
isOneToOne: false
      referencedRelation: "sales"
      referencedColumns: ["store_id","id"]
    }
                  ]
                },"sales": {
                  Row: {
                    "actor_id": string,"amount": number,"id": string,"order_id": string,"paid_amount": number | null,"payment_method": Database["public"]['Enums']["payment_method"],"presale": boolean,"sold_at": string,"store_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "actor_id": string,"amount": number,"id"?: string,"order_id": string,"paid_amount"?: number | null,"payment_method": Database["public"]['Enums']["payment_method"],"presale"?: boolean,"sold_at"?: string,"store_id": string
                  }
                  Update: {
                    "actor_id"?: string,"amount"?: number,"id"?: string,"order_id"?: string,"paid_amount"?: number | null,"payment_method"?: Database["public"]['Enums']["payment_method"],"presale"?: boolean,"sold_at"?: string,"store_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "sales_actor_id_fkey"
      columns: ["actor_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "sales_store_id_order_id_fkey"
      columns: ["store_id","order_id"]
isOneToOne: false
      referencedRelation: "orders"
      referencedColumns: ["store_id","id"]
    },{
      foreignKeyName: "sales_store_id_order_id_fkey"
      columns: ["store_id","order_id"]
isOneToOne: false
      referencedRelation: "v_order_overview"
      referencedColumns: ["store_id","id"]
    }
                  ]
                },"stock_lots": {
                  Row: {
                    "book_id": string,"created_at": string,"id": string,"purchase_rate": number | null,"qty": number,"store_id": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "book_id": string,"created_at"?: string,"id"?: string,"purchase_rate"?: number | null,"qty"?: number,"store_id": string,"updated_at"?: string
                  }
                  Update: {
                    "book_id"?: string,"created_at"?: string,"id"?: string,"purchase_rate"?: number | null,"qty"?: number,"store_id"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "stock_lots_store_id_book_id_fkey"
      columns: ["store_id","book_id"]
isOneToOne: false
      referencedRelation: "books"
      referencedColumns: ["store_id","id"]
    },{
      foreignKeyName: "stock_lots_store_id_fkey"
      columns: ["store_id"]
isOneToOne: false
      referencedRelation: "stores"
      referencedColumns: ["id"]
    }
                  ]
                },"stock_movements": {
                  Row: {
                    "actor_id": string,"adjust_reason": Database["public"]['Enums']["adjust_reason"] | null,"affects": string,"book_id": string,"created_at": string,"id": string,"idempotency_key": string | null,"lot_id": string | null,"memo": string | null,"on_hand_after": number,"order_id": string | null,"qty_delta": number,"receipt_id": string | null,"return_id": string | null,"store_id": string,"supplier_id": string | null,"type": Database["public"]['Enums']["movement_type"]
                  }
                  ComputedFields: never
                  Insert: {
                    "actor_id": string,"adjust_reason"?: Database["public"]['Enums']["adjust_reason"] | null,"affects": string,"book_id": string,"created_at"?: string,"id"?: string,"idempotency_key"?: string | null,"lot_id"?: string | null,"memo"?: string | null,"on_hand_after": number,"order_id"?: string | null,"qty_delta": number,"receipt_id"?: string | null,"return_id"?: string | null,"store_id": string,"supplier_id"?: string | null,"type": Database["public"]['Enums']["movement_type"]
                  }
                  Update: {
                    "actor_id"?: string,"adjust_reason"?: Database["public"]['Enums']["adjust_reason"] | null,"affects"?: string,"book_id"?: string,"created_at"?: string,"id"?: string,"idempotency_key"?: string | null,"lot_id"?: string | null,"memo"?: string | null,"on_hand_after"?: number,"order_id"?: string | null,"qty_delta"?: number,"receipt_id"?: string | null,"return_id"?: string | null,"store_id"?: string,"supplier_id"?: string | null,"type"?: Database["public"]['Enums']["movement_type"]
                  }
                  Relationships: [
                    {
      foreignKeyName: "stock_movements_actor_id_fkey"
      columns: ["actor_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "stock_movements_store_id_book_id_fkey"
      columns: ["store_id","book_id"]
isOneToOne: false
      referencedRelation: "books"
      referencedColumns: ["store_id","id"]
    },{
      foreignKeyName: "stock_movements_store_id_lot_id_fkey"
      columns: ["store_id","lot_id"]
isOneToOne: false
      referencedRelation: "stock_lots"
      referencedColumns: ["store_id","id"]
    },{
      foreignKeyName: "stock_movements_store_id_order_id_fkey"
      columns: ["store_id","order_id"]
isOneToOne: false
      referencedRelation: "orders"
      referencedColumns: ["store_id","id"]
    },{
      foreignKeyName: "stock_movements_store_id_order_id_fkey"
      columns: ["store_id","order_id"]
isOneToOne: false
      referencedRelation: "v_order_overview"
      referencedColumns: ["store_id","id"]
    },{
      foreignKeyName: "stock_movements_store_id_receipt_id_fkey"
      columns: ["store_id","receipt_id"]
isOneToOne: false
      referencedRelation: "receipts"
      referencedColumns: ["store_id","id"]
    },{
      foreignKeyName: "stock_movements_store_id_return_id_fkey"
      columns: ["store_id","return_id"]
isOneToOne: false
      referencedRelation: "returns"
      referencedColumns: ["store_id","id"]
    },{
      foreignKeyName: "stock_movements_store_id_supplier_id_fkey"
      columns: ["store_id","supplier_id"]
isOneToOne: false
      referencedRelation: "suppliers"
      referencedColumns: ["store_id","id"]
    }
                  ]
                },"store_business_info": {
                  Row: {
                    "business_item": string | null,"business_name": string,"business_no": string,"business_type": string | null,"representative_name": string,"store_id": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "business_item"?: string | null,"business_name": string,"business_no": string,"business_type"?: string | null,"representative_name": string,"store_id": string,"updated_at"?: string
                  }
                  Update: {
                    "business_item"?: string | null,"business_name"?: string,"business_no"?: string,"business_type"?: string | null,"representative_name"?: string,"store_id"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "store_business_info_store_id_fkey"
      columns: ["store_id"]
isOneToOne: true
      referencedRelation: "stores"
      referencedColumns: ["id"]
    }
                  ]
                },"stores": {
                  Row: {
                    "address": string | null,"book_seq": number,"business_hours": string | null,"closed_at": string | null,"created_at": string,"fax": string | null,"genres": (string)[],"id": string,"logo_url": string | null,"name": string,"order_prefix": string,"order_seq": number,"order_seq_date": string | null,"phone": string | null,"pickup_hold_days": number,"pickup_message_template": string,"plan_id": string,"po_seq": number,"po_seq_date": string | null,"purged_at": string | null,"slug": string,"status": Database["public"]['Enums']["store_status"],"status_before_suspend": Database["public"]['Enums']["store_status"] | null,"support_access_until": string | null,"suspended_reason": string | null,"trial_ends_at": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "address"?: string | null,"book_seq"?: number,"business_hours"?: string | null,"closed_at"?: string | null,"created_at"?: string,"fax"?: string | null,"genres"?: (string)[],"id"?: string,"logo_url"?: string | null,"name": string,"order_prefix"?: string,"order_seq"?: number,"order_seq_date"?: string | null,"phone"?: string | null,"pickup_hold_days"?: number,"pickup_message_template"?: string,"plan_id": string,"po_seq"?: number,"po_seq_date"?: string | null,"purged_at"?: string | null,"slug": string,"status"?: Database["public"]['Enums']["store_status"],"status_before_suspend"?: Database["public"]['Enums']["store_status"] | null,"support_access_until"?: string | null,"suspended_reason"?: string | null,"trial_ends_at"?: string | null
                  }
                  Update: {
                    "address"?: string | null,"book_seq"?: number,"business_hours"?: string | null,"closed_at"?: string | null,"created_at"?: string,"fax"?: string | null,"genres"?: (string)[],"id"?: string,"logo_url"?: string | null,"name"?: string,"order_prefix"?: string,"order_seq"?: number,"order_seq_date"?: string | null,"phone"?: string | null,"pickup_hold_days"?: number,"pickup_message_template"?: string,"plan_id"?: string,"po_seq"?: number,"po_seq_date"?: string | null,"purged_at"?: string | null,"slug"?: string,"status"?: Database["public"]['Enums']["store_status"],"status_before_suspend"?: Database["public"]['Enums']["store_status"] | null,"support_access_until"?: string | null,"suspended_reason"?: string | null,"trial_ends_at"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "stores_plan_id_fkey"
      columns: ["plan_id"]
isOneToOne: false
      referencedRelation: "plans"
      referencedColumns: ["id"]
    }
                  ]
                },"subscriptions": {
                  Row: {
                    "billing_customer_key": string | null,"canceled_at": string | null,"current_period_end": string | null,"grace_until": string | null,"id": string,"last_attempt_at": string | null,"payment_method_label": string | null,"payment_provider": string | null,"plan_id": string,"status": Database["public"]['Enums']["subscription_status"],"store_id": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "billing_customer_key"?: string | null,"canceled_at"?: string | null,"current_period_end"?: string | null,"grace_until"?: string | null,"id"?: string,"last_attempt_at"?: string | null,"payment_method_label"?: string | null,"payment_provider"?: string | null,"plan_id": string,"status"?: Database["public"]['Enums']["subscription_status"],"store_id": string,"updated_at"?: string
                  }
                  Update: {
                    "billing_customer_key"?: string | null,"canceled_at"?: string | null,"current_period_end"?: string | null,"grace_until"?: string | null,"id"?: string,"last_attempt_at"?: string | null,"payment_method_label"?: string | null,"payment_provider"?: string | null,"plan_id"?: string,"status"?: Database["public"]['Enums']["subscription_status"],"store_id"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "subscriptions_plan_id_fkey"
      columns: ["plan_id"]
isOneToOne: false
      referencedRelation: "plans"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "subscriptions_store_id_fkey"
      columns: ["store_id"]
isOneToOne: true
      referencedRelation: "stores"
      referencedColumns: ["id"]
    }
                  ]
                },"supplier_return_items": {
                  Row: {
                    "adjust_movement_id": string,"book_id": string,"id": string,"qty": number,"store_id": string,"supplier_return_id": string,"unit_cost": number | null
                  }
                  ComputedFields: never
                  Insert: {
                    "adjust_movement_id": string,"book_id": string,"id"?: string,"qty": number,"store_id": string,"supplier_return_id": string,"unit_cost"?: number | null
                  }
                  Update: {
                    "adjust_movement_id"?: string,"book_id"?: string,"id"?: string,"qty"?: number,"store_id"?: string,"supplier_return_id"?: string,"unit_cost"?: number | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "supplier_return_items_store_id_adjust_movement_id_fkey"
      columns: ["store_id","adjust_movement_id"]
isOneToOne: false
      referencedRelation: "stock_movements"
      referencedColumns: ["store_id","id"]
    },{
      foreignKeyName: "supplier_return_items_store_id_adjust_movement_id_fkey"
      columns: ["store_id","adjust_movement_id"]
isOneToOne: false
      referencedRelation: "v_pending_supplier_returns"
      referencedColumns: ["store_id","movement_id"]
    },{
      foreignKeyName: "supplier_return_items_store_id_book_id_fkey"
      columns: ["store_id","book_id"]
isOneToOne: false
      referencedRelation: "books"
      referencedColumns: ["store_id","id"]
    },{
      foreignKeyName: "supplier_return_items_store_id_supplier_return_id_fkey"
      columns: ["store_id","supplier_return_id"]
isOneToOne: false
      referencedRelation: "supplier_returns"
      referencedColumns: ["store_id","id"]
    }
                  ]
                },"supplier_returns": {
                  Row: {
                    "actor_id": string,"created_at": string,"id": string,"memo": string | null,"returned_at": string,"store_id": string,"supplier_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "actor_id": string,"created_at"?: string,"id"?: string,"memo"?: string | null,"returned_at"?: string,"store_id": string,"supplier_id": string
                  }
                  Update: {
                    "actor_id"?: string,"created_at"?: string,"id"?: string,"memo"?: string | null,"returned_at"?: string,"store_id"?: string,"supplier_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "supplier_returns_actor_id_fkey"
      columns: ["actor_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "supplier_returns_store_id_fkey"
      columns: ["store_id"]
isOneToOne: false
      referencedRelation: "stores"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "supplier_returns_store_id_supplier_id_fkey"
      columns: ["store_id","supplier_id"]
isOneToOne: false
      referencedRelation: "suppliers"
      referencedColumns: ["store_id","id"]
    }
                  ]
                },"suppliers": {
                  Row: {
                    "address": string | null,"business_no": string | null,"contact": string | null,"created_at": string,"email": string | null,"fax": string | null,"id": string,"is_active": boolean,"kind": string | null,"memo": string | null,"name": string,"partner_code": string | null,"phone": string | null,"store_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "address"?: string | null,"business_no"?: string | null,"contact"?: string | null,"created_at"?: string,"email"?: string | null,"fax"?: string | null,"id"?: string,"is_active"?: boolean,"kind"?: string | null,"memo"?: string | null,"name": string,"partner_code"?: string | null,"phone"?: string | null,"store_id": string
                  }
                  Update: {
                    "address"?: string | null,"business_no"?: string | null,"contact"?: string | null,"created_at"?: string,"email"?: string | null,"fax"?: string | null,"id"?: string,"is_active"?: boolean,"kind"?: string | null,"memo"?: string | null,"name"?: string,"partner_code"?: string | null,"phone"?: string | null,"store_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "suppliers_store_id_fkey"
      columns: ["store_id"]
isOneToOne: false
      referencedRelation: "stores"
      referencedColumns: ["id"]
    }
                  ]
                },"usage_counters": {
                  Row: {
                    "ai_member_count": number,"ai_public_count": number,"library_count": number,"month": string,"order_count": number,"store_id": string,"yes24_count": number
                  }
                  ComputedFields: never
                  Insert: {
                    "ai_member_count"?: number,"ai_public_count"?: number,"library_count"?: number,"month": string,"order_count"?: number,"store_id": string,"yes24_count"?: number
                  }
                  Update: {
                    "ai_member_count"?: number,"ai_public_count"?: number,"library_count"?: number,"month"?: string,"order_count"?: number,"store_id"?: string,"yes24_count"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "usage_counters_store_id_fkey"
      columns: ["store_id"]
isOneToOne: false
      referencedRelation: "stores"
      referencedColumns: ["id"]
    }
                  ]
                }
          }
          Views: {
            "v_order_overview": {
                  Row: {
                    "assignee_id": string | null,"cancel_reason": string | null,"canceled_at": string | null,"channel": Database["public"]['Enums']["order_channel"],"completed_at": string | null,"created_at": string,"created_by": string,"customer_id": string,"id": string,"idempotency_key": string,"is_overdue": boolean | null,"memo": string | null,"order_no": string,"ready_at": string | null,"returned_at": string | null,"status": Database["public"]['Enums']["order_status"],"store_id": string,"total_amount": number,"updated_at": string
                  }
                  ComputedFields: never
                  Relationships: [
                    {
      foreignKeyName: "orders_assignee_id_fkey"
      columns: ["assignee_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "orders_created_by_fkey"
      columns: ["created_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "orders_store_id_customer_id_fkey"
      columns: ["store_id","customer_id"]
isOneToOne: false
      referencedRelation: "customers"
      referencedColumns: ["store_id","id"]
    },{
      foreignKeyName: "orders_store_id_fkey"
      columns: ["store_id"]
isOneToOne: false
      referencedRelation: "stores"
      referencedColumns: ["id"]
    }
                  ]
                },"v_pending_supplier_returns": {
                  Row: {
                    "actor_id": string,"book_id": string,"created_at": string,"movement_id": string,"qty": number | null,"store_id": string,"supplier_id": string | null
                  }
                  ComputedFields: never
                  Insert: {
                           "actor_id"?: string | null,"book_id"?: string | null,"created_at"?: string | null,"movement_id"?: string | null,"qty"?: never,"store_id"?: string | null,"supplier_id"?: string | null
                         }
                        Update: {
                           "actor_id"?: string | null,"book_id"?: string | null,"created_at"?: string | null,"movement_id"?: string | null,"qty"?: never,"store_id"?: string | null,"supplier_id"?: string | null
                         }
                        Relationships: [
                    {
      foreignKeyName: "stock_movements_actor_id_fkey"
      columns: ["actor_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "stock_movements_store_id_book_id_fkey"
      columns: ["store_id","book_id"]
isOneToOne: false
      referencedRelation: "books"
      referencedColumns: ["store_id","id"]
    },{
      foreignKeyName: "stock_movements_store_id_supplier_id_fkey"
      columns: ["store_id","supplier_id"]
isOneToOne: false
      referencedRelation: "suppliers"
      referencedColumns: ["store_id","id"]
    }
                  ]
                }
          }
          Functions: {
            "accept_invitation":
{ Args: { "p_token": string }; Returns: string
                           },
"add_restock_watch":
{ Args: { "p_book": string,"p_customer": string }; Returns: string
                           },
"adjust_stock":
{ Args: { "p_book": string,"p_delta": number,"p_idem_key": string,"p_lot"?: string,"p_memo"?: string,"p_reason": Database["public"]['Enums']["adjust_reason"],"p_supplier"?: string }; Returns: Json
                           },
"admin_billing_overview":
{ Args: Record<PropertyKey, never>; Returns: {
              "canceled_at": string,"current_period_end": string,"grace_until": string,"last_invoice_at": string,"last_invoice_status": Database["public"]['Enums']["invoice_status"],"name": string,"payment_method_label": string,"plan_id": string,"plan_name": string,"slug": string,"store_id": string,"store_status": Database["public"]['Enums']["store_status"],"sub_status": Database["public"]['Enums']["subscription_status"]
            }[]
                           },
"admin_change_plan":
{ Args: { "p_plan": string,"p_reason": string,"p_store": string }; Returns: undefined
                           },
"admin_create_notice":
{ Args: { "p_body": string,"p_ends": string,"p_starts": string,"p_title": string }; Returns: string
                           },
"admin_delete_notice":
{ Args: { "p_notice": string }; Returns: undefined
                           },
"admin_error_counts":
{ Args: { "p_days"?: number }; Returns: {
              "day": string,"errors": number,"service": string
            }[]
                           },
"admin_extend_billing":
{ Args: { "p_days": number,"p_reason": string,"p_store": string }; Returns: undefined
                           },
"admin_extend_trial":
{ Args: { "p_days": number,"p_reason": string,"p_store": string }; Returns: undefined
                           },
"admin_invite_owner":
{ Args: { "p_email": string,"p_store": string }; Returns: Json
                           },
"admin_invoices":
{ Args: { "p_limit"?: number }; Returns: {
              "amount": number,"created_at": string,"failure_code": string,"id": string,"paid_at": string,"period": string,"provider_payment_id": string,"slug": string,"status": Database["public"]['Enums']["invoice_status"],"store_id": string,"store_name": string
            }[]
                           },
"admin_platform_usage":
{ Args: Record<PropertyKey, never>; Returns: Json
                           },
"admin_record_refund":
{ Args: { "p_invoice": string,"p_reason": string }; Returns: undefined
                           },
"admin_replace_owner":
{ Args: { "p_new_owner": string,"p_reason": string,"p_store": string }; Returns: undefined
                           },
"admin_set_billing_enabled":
{ Args: { "p_enabled": boolean }; Returns: undefined
                           },
"admin_store_detail":
{ Args: { "p_store": string }; Returns: Json
                           },
"admin_store_list":
{ Args: Record<PropertyKey, never>; Returns: {
              "created_at": string,"id": string,"last_activity_at": string,"member_count": number,"name": string,"plan_id": string,"plan_name": string,"slug": string,"status": Database["public"]['Enums']["store_status"]
            }[]
                           },
"admin_suspend_store":
{ Args: { "p_reason": string,"p_store": string }; Returns: undefined
                           },
"admin_unsuspend_store":
{ Args: { "p_reason": string,"p_store": string }; Returns: undefined
                           },
"admin_update_plan":
{ Args: { "p_max_ai": number,"p_max_books": number,"p_max_members": number,"p_plan": string }; Returns: undefined
                           },
"admin_update_settings":
{ Args: { "p_default_plan": string,"p_reserved_slugs": (string)[],"p_yes24_data_to_ai": boolean }; Returns: undefined
                           },
"admin_usage":
{ Args: Record<PropertyKey, never>; Returns: {
              "ai_member": number,"ai_public": number,"books": number,"max_ai": number,"max_books": number,"max_members": number,"members": number,"month_orders": number,"name": string,"plan_name": string,"slug": string,"status": Database["public"]['Enums']["store_status"],"store_id": string,"usage_ratio": number,"yes24": number
            }[]
                           },
"billing_charge_candidates":
{ Args: Record<PropertyKey, never>; Returns: {
              "amount": number,"billing_key": string,"customer_key": string,"plan_id": string,"plan_name": string,"provider": string,"store_id": string
            }[]
                           },
"billing_context":
{ Args: { "p_store": string }; Returns: Json
                           },
"billing_log_error":
{ Args: { "p_detail": string }; Returns: undefined
                           },
"billing_mark_attempt":
{ Args: { "p_store": string }; Returns: undefined
                           },
"billing_purge_candidates":
{ Args: Record<PropertyKey, never>; Returns: {
              "logo_path": string,"store_id": string
            }[]
                           },
"billing_purge_old_audit":
{ Args: Record<PropertyKey, never>; Returns: number
                           },
"billing_record_payment":
{ Args: { "p_amount": number,"p_customer_key": string,"p_failure_code"?: string,"p_paid_at"?: string,"p_payment_id": string,"p_status": string }; Returns: Json
                           },
"billing_save_payment_method":
{ Args: { "p_actor": string,"p_billing_key": string,"p_label": string,"p_provider": string,"p_store": string }; Returns: undefined
                           },
"can_read_store":
{ Args: { "p_store": string }; Returns: boolean
                           },
"can_support_read":
{ Args: { "p_store": string }; Returns: boolean
                           },
"cancel_invitation":
{ Args: { "p_invitation": string }; Returns: undefined
                           },
"cancel_order":
{ Args: { "p_order": string,"p_reason": string }; Returns: Json
                           },
"cancel_ownership_transfer":
{ Args: { "p_transfer": string }; Returns: undefined
                           },
"cancel_purchase_order":
{ Args: { "p_po": string,"p_reason": string }; Returns: undefined
                           },
"cancel_receipt":
{ Args: { "p_reason": string,"p_receipt": string }; Returns: Json
                           },
"cancel_subscription":
{ Args: { "p_store": string }; Returns: Json
                           },
"change_plan":
{ Args: { "p_plan": string,"p_store": string }; Returns: undefined
                           },
"check_ai_quota":
{ Args: { "p_ip_hash"?: string,"p_kind": Database["public"]['Enums']["ai_kind"],"p_session_key"?: string,"p_slug": string,"p_user"?: string }; Returns: Json
                           },
"check_store_slug":
{ Args: { "p_slug": string }; Returns: Json
                           },
"complete_order":
{ Args: { "p_allow_negative"?: boolean,"p_lots"?: Json,"p_order": string,"p_paid_amount"?: number,"p_payment_method": Database["public"]['Enums']["payment_method"] }; Returns: Json
                           },
"confirm_purchase_order":
{ Args: { "p_po": string }; Returns: undefined
                           },
"create_book":
{ Args: { "p_book": Json,"p_store": string }; Returns: {
              "book_code": string,"id": string
            }[]
                           },
"create_order":
{ Args: { "p_assignee"?: string,"p_channel": Database["public"]['Enums']["order_channel"],"p_customer": string,"p_idem_key": string,"p_items": Json,"p_memo"?: string,"p_store": string }; Returns: Json
                           },
"create_store":
{ Args: { "p_name": string,"p_prefix": string,"p_slug": string }; Returns: string
                           },
"create_supplier_return":
{ Args: { "p_items": Json,"p_memo"?: string,"p_returned_at"?: string,"p_store": string,"p_supplier": string }; Returns: string
                           },
"export_store_dataset":
{ Args: { "p_kind": string,"p_store": string }; Returns: Json[]
                           },
"export_store_dataset_all":
{ Args: { "p_kind": string,"p_store": string }; Returns: Json
                           },
"import_books":
{ Args: { "p_batch": string,"p_books": Json,"p_store": string }; Returns: Json
                           },
"invite_member":
{ Args: { "p_email": string,"p_store": string }; Returns: Json
                           },
"is_low_stock":
{ Args: { "b": Omit<Database["public"]['Tables']["books"]['Row'], Database["public"]['Tables']["books"]['ComputedFields']> }; Returns: boolean
                           },
"is_overdue":
{ Args: { "o": Omit<Database["public"]['Tables']["orders"]['Row'], Database["public"]['Tables']["orders"]['ComputedFields']> }; Returns: boolean
                           },
"is_platform_admin":
{ Args: Record<PropertyKey, never>; Returns: boolean
                           },
"is_store_member":
{ Args: { "p_roles"?: (string)[],"p_store": string }; Returns: boolean
                           },
"log_store_export":
{ Args: { "p_store": string }; Returns: undefined
                           },
"log_support_view":
{ Args: { "p_screen": string,"p_store": string }; Returns: undefined
                           },
"mark_watch_notified":
{ Args: { "p_watch": string }; Returns: undefined
                           },
"merge_customers":
{ Args: { "p_from": string,"p_into": string }; Returns: undefined
                           },
"my_membership":
{ Args: Record<PropertyKey, never>; Returns: {
              "display_name": string,"name": string,"role": Database["public"]['Enums']["member_role"],"slug": string,"status": Database["public"]['Enums']["store_status"],"store_id": string
            }[]
                           },
"public_plans":
{ Args: Record<PropertyKey, never>; Returns: {
              "id": string,"max_ai_per_month": number,"max_books": number,"max_members": number,"monthly_price": number,"name": string
            }[]
                           },
"public_store_profile":
{ Args: { "p_slug": string }; Returns: {
              "is_open": boolean,"logo_url": string,"name": string,"phone": string
            }[]
                           },
"purchase_order_issuer":
{ Args: { "p_store": string }; Returns: Json
                           },
"purge_closed_store":
{ Args: { "p_store": string }; Returns: undefined
                           },
"receive_stock":
{ Args: { "p_idem_key": string,"p_invoice_no"?: string,"p_items": Json,"p_memo"?: string,"p_received_at"?: string,"p_store": string,"p_supplier": string }; Returns: Json
                           },
"record_ai_usage":
{ Args: { "p_cache_hit"?: boolean,"p_ip_hash"?: string,"p_kind": Database["public"]['Enums']["ai_kind"],"p_query"?: string,"p_session_key"?: string,"p_slug": string,"p_user"?: string }; Returns: Json
                           },
"record_library_call":
{ Args: { "p_slug": string }; Returns: undefined
                           },
"record_yes24_call":
{ Args: { "p_slug": string }; Returns: undefined
                           },
"remove_member":
{ Args: { "p_membership": string }; Returns: Json
                           },
"request_ownership_transfer":
{ Args: { "p_store": string,"p_to_user": string }; Returns: string
                           },
"reserve_for_order":
{ Args: { "p_items"?: (string)[],"p_order": string }; Returns: Json
                           },
"respond_ownership_transfer":
{ Args: { "p_accept": boolean,"p_transfer": string }; Returns: undefined
                           },
"resume_subscription":
{ Args: { "p_store": string }; Returns: undefined
                           },
"return_sale":
{ Args: { "p_idem_key": string,"p_items": Json,"p_reason": string,"p_refund_amount": number,"p_sale": string }; Returns: Json
                           },
"sales_by_book":
{ Args: { "p_from": string,"p_store": string,"p_to": string }; Returns: Json
                           },
"sales_by_channel":
{ Args: { "p_from": string,"p_store": string,"p_to": string }; Returns: Json
                           },
"sales_by_period":
{ Args: { "p_from": string,"p_store": string,"p_to": string,"p_unit": string }; Returns: Json
                           },
"sales_by_supplier":
{ Args: { "p_from": string,"p_store": string,"p_to": string }; Returns: Json
                           },
"sales_summary":
{ Args: { "p_from": string,"p_store": string,"p_to": string }; Returns: Json
                           },
"save_business_info":
{ Args: { "p_info": Json,"p_store": string }; Returns: undefined
                           },
"save_customer":
{ Args: { "p_customer"?: string,"p_data": Json,"p_store": string }; Returns: string
                           },
"save_purchase_order":
{ Args: { "p_expected_at"?: string,"p_idem_key": string,"p_items": Json,"p_memo"?: string,"p_po"?: string,"p_store": string,"p_supplier": string }; Returns: string
                           },
"save_store_profile":
{ Args: { "p_business"?: Json,"p_patch"?: Json,"p_store": string }; Returns: undefined
                           },
"save_supplier":
{ Args: { "p_data": Json,"p_store": string,"p_supplier"?: string }; Returns: string
                           },
"search_orders":
{ Args: { "p_query"?: string,"p_store": string }; Returns: {
              "assignee_id": string | null,
"cancel_reason": string | null,
"canceled_at": string | null,
"channel": Database["public"]['Enums']["order_channel"],
"completed_at": string | null,
"created_at": string,
"created_by": string,
"customer_id": string,
"id": string,
"idempotency_key": string,
"memo": string | null,
"order_no": string,
"ready_at": string | null,
"returned_at": string | null,
"status": Database["public"]['Enums']["order_status"],
"store_id": string,
"total_amount": number,
"updated_at": string
            }[]
                          SetofOptions: {
        from: "*"
        to: "orders"
        isOneToOne: false
        isSetofReturn: true
      } },
"set_order_assignee":
{ Args: { "p_assignee": string,"p_order": string }; Returns: undefined
                           },
"set_order_item_purchase":
{ Args: { "p_expected_at"?: string,"p_item": string,"p_memo"?: string,"p_ordered_at"?: string,"p_supplier"?: string }; Returns: undefined
                           },
"set_order_status":
{ Args: { "p_note"?: string,"p_order": string,"p_to": Database["public"]['Enums']["order_status"] }; Returns: undefined
                           },
"set_supplier_active":
{ Args: { "p_active": boolean,"p_supplier": string }; Returns: undefined
                           },
"set_support_access":
{ Args: { "p_on": boolean,"p_store": string }; Returns: string
                           },
"store_billing_state":
{ Args: { "p_store": string }; Returns: Json
                           },
"store_is_writable":
{ Args: { "p_store": string }; Returns: boolean
                           },
"store_member_names":
{ Args: { "p_store": string }; Returns: {
              "display_name": string,"user_id": string
            }[]
                           },
"take_external_call":
{ Args: { "p_limit": number,"p_service": string }; Returns: boolean
                           },
"update_book":
{ Args: { "p_book": string,"p_patch": Json }; Returns: undefined
                           },
"update_my_profile":
{ Args: { "p_display_name": string,"p_phone": string }; Returns: undefined
                           },
"update_store_settings":
{ Args: { "p_patch": Json,"p_store": string }; Returns: undefined
                           }
          }
          Enums: {
            "adjust_reason": "stock_count"|"damage_loss"|"supplier_return"|"receipt_error"|"other","ai_kind": "search"|"content","content_channel": "instagram"|"facebook_blog"|"pop","invoice_status": "pending"|"paid"|"failed"|"refunded","member_role": "owner"|"staff","member_status": "active"|"removed","movement_type": "receive"|"adjust"|"reserve"|"release"|"sale"|"sale_return","order_channel": "phone"|"dm"|"visit"|"other","order_status": "received"|"confirmed"|"awaiting_stock"|"ready"|"completed"|"canceled"|"returned","payment_method": "cash"|"card"|"transfer"|"other","po_status": "draft"|"ordered"|"partial"|"completed"|"canceled","store_status": "trial"|"active"|"past_due"|"read_only"|"suspended"|"closed","subscription_status": "trialing"|"active"|"past_due"|"canceled","transfer_status": "pending"|"accepted"|"declined"|"canceled"|"expired"
          }
          CompositeTypes: {
            [_ in never]: never
          }
        }
}

type DatabaseWithoutInternals = Omit<Database, '__InternalSupabase'>

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
  ? (DefaultSchema["Tables"] & DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
      Row: infer R
    }
    ? R
    : never
  : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
  ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
      Insert: infer I
    }
    ? I
    : never
  : never

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
  ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
      Update: infer U
    }
    ? U
    : never
  : never

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never = never
> = DefaultSchemaEnumNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
  ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
  : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never = never
> = PublicCompositeTypeNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
  ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
  : never

export const Constants = {
  "graphql_public": {
          Enums: {
            
          }
        },"public": {
          Enums: {
            "adjust_reason": ["stock_count", "damage_loss", "supplier_return", "receipt_error", "other"],"ai_kind": ["search", "content"],"content_channel": ["instagram", "facebook_blog", "pop"],"invoice_status": ["pending", "paid", "failed", "refunded"],"member_role": ["owner", "staff"],"member_status": ["active", "removed"],"movement_type": ["receive", "adjust", "reserve", "release", "sale", "sale_return"],"order_channel": ["phone", "dm", "visit", "other"],"order_status": ["received", "confirmed", "awaiting_stock", "ready", "completed", "canceled", "returned"],"payment_method": ["cash", "card", "transfer", "other"],"po_status": ["draft", "ordered", "partial", "completed", "canceled"],"store_status": ["trial", "active", "past_due", "read_only", "suspended", "closed"],"subscription_status": ["trialing", "active", "past_due", "canceled"],"transfer_status": ["pending", "accepted", "declined", "canceled", "expired"]
          }
        }
} as const
