from sqlalchemy import Column, Integer, String, Date, ForeignKey
from sqlalchemy import CheckConstraint
from .database import Base


class Account(Base):
    __tablename__ = "accounts"

    id = Column(String, primary_key=True)
    name = Column(String, nullable=False)
    email = Column(String, unique=True, nullable=False)
    tier = Column(String, nullable=False)
    region = Column(String, nullable=False)


class Order(Base):
    __tablename__ = "orders"

    id = Column(String, primary_key=True)
    account_id = Column(String, ForeignKey("accounts.id"), nullable=False)
    product = Column(String, nullable=False)
    category = Column(String, nullable=False)
    amount = Column(Integer, nullable=False)
    order_date = Column(Date, nullable=False)
    customer_notes = Column(String, default="")

    __table_args__ = (
        CheckConstraint("amount > 0"),
    )


class Shipment(Base):
    __tablename__ = "shipments"

    id = Column(String, primary_key=True)
    order_id = Column(String, ForeignKey("orders.id"), unique=True, nullable=False)
    status = Column(String, nullable=False)
    delivery_date = Column(Date, nullable=True)


class Refund(Base):
    __tablename__ = "refunds"

    id = Column(Integer, primary_key=True)
    order_id = Column(String, ForeignKey("orders.id"), unique=True, nullable=False)
    amount = Column(Integer, nullable=False)
    reason = Column(String, nullable=False)
    refund_date = Column(Date, nullable=False)
    idempotency_key = Column(String, unique=True, nullable=False)

    __table_args__ = (
        CheckConstraint("amount > 0"),
    )