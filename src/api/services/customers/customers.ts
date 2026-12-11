import { createApiClient } from "../../axios-client/axiosClient";
import {
  Customer,
  CustomerAssetsQuery,
  CustomerAssetsResponse,
  CustomerJobsQuery,
  CustomerJobsResponse,
  CustomerOrdersQuery,
  CustomerOrdersResponse,
} from "./customers.types";
import axios, { AxiosResponse } from "axios";

const customersAxiosClient = createApiClient({ basePath: "/v1/customers" });

const searchCustomers = async (
  ascId: string,
  searchParams: Record<string, string>,
  errorMessage: string,
): Promise<Customer[] | null> => {
  try {
    const response: AxiosResponse<Customer[]> = await customersAxiosClient.get<Customer[]>(
      `/search/${ascId}`,
      {
        params: searchParams,
      },
    );
    return response.data;
  } catch (error) {
    throw new Error(
      `${errorMessage} ${(axios.isAxiosError(error) && error.message) || String(error)}`,
    );
  }
};

export const getCustomerByFirstName = async (
  ascId: string,
  firstName: string,
): Promise<Customer[] | null> => {
  return searchCustomers(ascId, { firstName }, "Error fetching customer by first name:");
};

export const getCustomerByLastName = async (
  ascId: string,
  lastName: string,
): Promise<Customer[] | null> => {
  return searchCustomers(ascId, { lastName }, "Error fetching customer by last name:");
};

export const getCustomerByMobileNumber = async (
  ascId: string,
  mobileNumber: string,
): Promise<Customer[] | null> => {
  return searchCustomers(ascId, { mobileNumber }, "Error fetching customer by mobile number:");
};

export const getCustomerByEmail = async (
  ascId: string,
  email: string,
): Promise<Customer[] | null> => {
  return searchCustomers(ascId, { primaryEmail: email }, "Error fetching customer by email:");
};

export const getCustomerByDealershipName = async (
  ascId: string,
  dealershipName: string,
): Promise<Customer[] | null> => {
  return searchCustomers(ascId, { dealershipName }, "Error fetching customer by dealership name:");
};

export const getCustomerByCompanyName = async (
  ascId: string,
  companyName: string,
): Promise<Customer[] | null> => {
  return searchCustomers(ascId, { companyName }, "Error fetching customer by company name:");
};

export const getCustomersByAsc = async (ascId: string): Promise<Customer[]> => {
  try {
    const response: AxiosResponse<Customer[]> = await customersAxiosClient.get<Customer[]>(
      `/asc/${ascId}`,
    );
    return response.data;
  } catch (error) {
    throw new Error(
      `Error fetching customers for ASC: ${(axios.isAxiosError(error) && error.message) || String(error)}`,
    );
  }
};

export const getCustomerById = async (customerId: string): Promise<Customer> => {
  try {
    const response: AxiosResponse<Customer> = await customersAxiosClient.get<Customer>(
      `/${customerId}`,
    );
    return response.data;
  } catch (error) {
    throw new Error(
      `Error fetching customer by id: ${(axios.isAxiosError(error) && error.message) || String(error)}`,
    );
  }
};

export const getCustomerJobs = async (
  customerId: string,
  query: CustomerJobsQuery = {},
): Promise<CustomerJobsResponse> => {
  const response = await customersAxiosClient.get<CustomerJobsResponse>(`/${customerId}/jobs`, {
    params: {
      searchTerm: query.searchTerm?.trim() || undefined,
      page: query.page ?? 0,
      size: query.size ?? 10,
      sortBy: query.sortBy,
      sortOrder: query.sortOrder,
    },
  });
  return response.data;
};

export const getCustomerOrders = async (
  customerId: string,
  query: CustomerOrdersQuery = {},
): Promise<CustomerOrdersResponse> => {
  const response = await customersAxiosClient.get<CustomerOrdersResponse>(`/${customerId}/orders`, {
    params: {
      searchTerm: query.searchTerm?.trim() || undefined,
      page: query.page ?? 0,
      size: query.size ?? 10,
    },
  });
  return response.data;
};

export const getCustomerAssets = async (
  customerId: string,
  query: CustomerAssetsQuery = {},
): Promise<CustomerAssetsResponse> => {
  const response = await customersAxiosClient.get<CustomerAssetsResponse>(`/${customerId}/assets`, {
    params: {
      searchTerm: query.searchTerm?.trim() || undefined,
      page: query.page ?? 0,
      size: query.size ?? 10,
    },
  });
  return response.data;
};

export interface UpdateCustomerQuery {
  pickupType: "PICKUP_IN_WORKSHOP" | "DELIVERY";
  isDraft?: boolean;
  isBillingAddressMandatory?: boolean;
}

export const updateCustomer = async (
  payload: Partial<Customer>,
  query: UpdateCustomerQuery,
): Promise<Customer> => {
  try {
    const response: AxiosResponse<Customer> = await customersAxiosClient.post<Customer>(
      "",
      payload,
      {
        params: {
          pickupType: query.pickupType,
          isDraft: query.isDraft ?? true,
          isBillingAddressMandatory: query.isBillingAddressMandatory ?? true,
        },
      },
    );
    return response.data;
  } catch (error) {
    throw new Error(
      `Error updating customer: ${(axios.isAxiosError(error) && error.message) || String(error)}`,
    );
  }
};
